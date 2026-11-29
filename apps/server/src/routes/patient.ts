import { zValidator } from "@hono/zod-validator";
import { isConfigured } from "@tellmed/partners/env";
import { withSql } from "@tellmed/partners/postgres";
import { sendSms } from "@tellmed/partners/vonage";
import { Hono } from "hono";
import { z } from "zod";
import { patientDetails } from "../db/sessions.ts";
import { redactTokens } from "../logRedact.ts";
import { linkCanGo, phoneEnd, signInPath } from "../patient/linkRules.ts";
import { linkFor } from "../patient/linkStore.ts";
import { linkState } from "../patient/sessionRules.ts";
import { smsOrigin } from "../patient/smsOrigin.ts";
import { type StartAnswer, startAnswer } from "../patient/startAnswer.ts";
import {
  endPatientSession,
  hashToken,
  openPatientLink,
  requestPatientLink,
  requirePatient,
  startPatientSession,
} from "../session.ts";

type Clinic = { id: string; slug: string; name: string };

type Intake = { id: string; status: string; language: string | null };

type PastAppointment = { id: string; startsAt: Date; doctor: string; status: string };

/** Spaces, dashes, dots and brackets dropped; `00` becomes `+`. */
export function normalisePhone(input: string): string {
  const compact = input.replace(/[\s\-().]/g, "");

  return compact.startsWith("00") ? `+${compact.slice(2)}` : compact;
}

/** International format: `+`, then 7 to 15 digits, no leading zero. */
export function isPhone(phone: string): boolean {
  return /^\+[1-9]\d{6,14}$/.test(phone);
}

async function clinicBySlug(slug: string): Promise<Clinic | undefined> {
  const rows = await withSql(
    (sql) => sql<Clinic[]>`select id, slug, name from clinics where slug = ${slug}`,
  );

  return rows[0];
}

/** One patient per phone per clinic: the existing one, or a new one. */
async function patientForPhone(clinicId: string, phone: string, language: string): Promise<string> {
  const rows = await withSql(
    (sql) => sql<{ id: string }[]>`
      insert into patients (clinic_id, phone, language)
      values (${clinicId}, ${phone}, ${language})
      on conflict (clinic_id, phone) do update set phone = excluded.phone
      returning id
    `,
  );

  const [row] = rows;

  if (!row) throw new Error("patient not saved");

  return row.id;
}

/**
 * The patient's newest open intake, or a new one in `language`. One transaction that locks the
 * patient's row first, so two requests at once wait in turn and get the same intake.
 */
async function openIntake(clinicId: string, patientId: string, language: string): Promise<Intake> {
  return withSql((sql) =>
    sql.begin(async (tx) => {
      await tx`select id from patients where id = ${patientId} for update`;

      const open = await tx<Intake[]>`
        select id, status, language from intakes
        where patient_id = ${patientId} and status = 'open'
        order by created_at desc limit 1
      `;

      if (open[0]) return open[0];

      const created = await tx<Intake[]>`
        insert into intakes (clinic_id, patient_id, language)
        values (${clinicId}, ${patientId}, ${language})
        returning id, status, language
      `;

      const [row] = created;

      if (!row) throw new Error("intake not saved");

      return row;
    }),
  );
}

async function appointmentsOf(patientId: string): Promise<PastAppointment[]> {
  return withSql(
    (sql) => sql<PastAppointment[]>`
      select a.id, a.starts_at as "startsAt", d.name as doctor, a.status
      from appointments a join doctors d on d.id = a.doctor_id
      where a.patient_id = ${patientId}
      order by a.starts_at desc
    `,
  );
}

const language = z.enum(["en", "de"]);

const start = z.object({ slug: z.string().min(1), phone: z.string().min(1), language });

const newIntake = z.object({ language });

const linkToken = z.object({ token: z.string().min(1).max(200) });

const smsText = {
  en: "Your TellMed link:",
  de: "Ihr TellMed-Link:",
};

let heldLogged = false;

/** In production without `PUBLIC_ORIGIN` no text goes out; said once in the log. */
function holdTexts(): void {
  if (heldLogged) return;
  heldLogged = true;
  console.warn("sms held: set PUBLIC_ORIGIN (https://<public host>) to text sign-in links");
}

/** Texts the link and says whether it went out. A failure is logged without the number. */
async function textLink(phone: string, text: string): Promise<boolean> {
  try {
    await sendSms(phone, text);

    return true;
  } catch (error) {
    console.warn(
      redactTokens(`sms failed: ${error instanceof Error ? error.message : "unknown error"}`),
    );

    return false;
  }
}

/** Patient entry: phone number, texted link, session, intake (task 3). */
export const patient = new Hono()
  // The clinic's public name, for the entry screen.
  .get("/clinic/:slug", async (c) => {
    const found = await clinicBySlug(c.req.param("slug"));

    if (!found) return c.json({ error: "clinic not found" }, 404);

    return c.json({ slug: found.slug, name: found.name });
  })
  // Phone in, sign-in link out. The link is texted when Vonage has keys, the cap allows it and
  // the server knows its public origin (`PUBLIC_ORIGIN`; outside production a loopback request
  // URL), and returned to the browser only with the demo switch, or without keys outside
  // production. When neither can happen, nothing is written.
  .post("/start", zValidator("json", start), async (c) => {
    const body = c.req.valid("json");
    const phone = normalisePhone(body.phone);

    if (!isPhone(phone)) return c.json({ error: "phone number not in international format" }, 400);

    const found = await clinicBySlug(body.slug);

    if (!found) return c.json({ error: "clinic not found" }, 404);

    const production = process.env.NODE_ENV === "production";

    // Never a request header: the origin decides where the token goes (`patient/smsOrigin.ts`).
    const origin = smsOrigin({
      publicOrigin: process.env.PUBLIC_ORIGIN,
      production,
      requestUrl: c.req.url,
    });

    if (origin === undefined) holdTexts();

    const delivery = {
      smsConfigured: isConfigured("vonage"),
      hasOrigin: origin !== undefined,
      onScreenSwitch: process.env.SIGNIN_LINK_ON_SCREEN,
      production,
    };

    // No text possible and no link on screen: answer before any row is written.
    if (!linkCanGo(delivery)) return c.json({ texted: false } satisfies StartAnswer);

    const patientId = await patientForPhone(found.id, phone, body.language);

    // Counted and stored in one transaction: no link past five live ones, none for a held text.
    const made = await requestPatientLink({
      patientId,
      clinicId: found.id,
      phone,
      ...delivery,
    });

    const link = made.token === undefined ? undefined : `/api/patient/link/${made.token}`;

    const texted =
      origin !== undefined &&
      link !== undefined &&
      made.text &&
      (await textLink(phone, `${smsText[body.language]} ${origin}${link}`));

    // The link goes to the browser only with the demo switch, or without SMS keys outside
    // production (`startAnswer.ts`).
    const answer: StartAnswer = startAnswer({ link, texted, ...delivery });

    return c.json(answer);
  })
  // The texted link, good for 30 minutes and more than once. Opening it signs nobody in (a
  // message app's preview opens it too, and a link someone else sent must not sign the reader in
  // as them): it goes to the sign-in page, the token in the fragment, which never reaches a
  // server. That page asks `/link/peek` and signs in with `/link/open` on Continue.
  .get("/link/:token", async (c) => {
    const token = c.req.param("token");
    const found = await linkFor(hashToken(token));

    if (!found) return c.json({ error: "link invalid or expired" }, 401);

    return c.redirect(signInPath(found.clinicSlug, token));
  })
  // What a link is for: the clinic and the phone's last two digits, or that it has expired.
  .post("/link/peek", zValidator("json", linkToken), async (c) => {
    const found = await linkFor(hashToken(c.req.valid("json").token));
    const state = linkState(found, new Date());
    const good = state === "good" && found !== undefined;

    // Expired or unknown: no name and no digits, only where to say so.
    return c.json({
      state,
      slug: found?.clinicSlug ?? null,
      clinicName: good ? found.clinicName : null,
      phoneEnd: good ? phoneEnd(found.phone) : null,
    });
  })
  // Continue on the sign-in page: a good link starts a session of its own.
  .post("/link/open", zValidator("json", linkToken), async (c) => {
    const opened = await openPatientLink(c.req.valid("json").token);

    if (opened.state !== "good") {
      return c.json({
        state: opened.state,
        slug: opened.state === "expired" ? opened.link.clinicSlug : null,
      });
    }

    await startPatientSession(c, opened.link.patientId);

    return c.json({ state: opened.state, slug: opened.link.clinicSlug });
  })
  // Signed in or not: the session row goes and the cookie is cleared.
  .post("/logout", async (c) => {
    await endPatientSession(c);

    return c.body(null, 204);
  })
  // The patient, and what the clinic has on file for them (each field null until known).
  .get("/me", requirePatient, async (c) => {
    const { id, clinicId, clinicSlug, name, phone, language } = c.var.patient;
    const details = await patientDetails(id);

    return c.json({
      id,
      clinicId,
      clinicSlug,
      name,
      phone,
      language,
      dateOfBirth: details?.dateOfBirth ?? null,
      age: details?.age ?? null,
      heightCm: details?.heightCm ?? null,
      weightKg: details?.weightKg ?? null,
    });
  })
  .get("/appointments", requirePatient, async (c) => {
    const rows = await appointmentsOf(c.var.patient.id);

    return c.json({
      appointments: rows.map((row) => ({ ...row, startsAt: row.startsAt.toISOString() })),
    });
  })
  // The patient's open intake, or a new one in the chosen language.
  .post("/intake", requirePatient, zValidator("json", newIntake), async (c) => {
    const { id, clinicId } = c.var.patient;
    const found = await openIntake(clinicId, id, c.req.valid("json").language);

    return c.json(found);
  });
