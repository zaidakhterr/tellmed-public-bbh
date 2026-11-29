// Journey: the whole patient path in one go, then the clinic sees it. Call on /c/demo, a phone
// number, the shown link into the intake, typed answers, a pin on the body picture, a booked time, and the
// appointment with its report, summary, pins and transcript in the clinic portal.
import type { DriveContext } from "../lib/browser.ts";
import {
  afternoonLine,
  afternoonWish,
  basicTopics,
  converse,
  copy,
  expectedBasics,
  lang,
  patientBasics,
  repeatedTopics,
  slotHours,
  slotsChanged,
  startAsNewPatient,
  topicOf,
  typeTurn,
} from "../lib/patient.ts";

export const reportKeys = [
  "main_complaint",
  "onset_and_course",
  "character",
  "severity",
  "better_or_worse_with",
  "other_symptoms",
  "history",
  "medications",
  "allergies",
  "red_flags_mentioned",
  "patient_quotes",
];

export default async function journey(ctx: DriveContext) {
  const { page } = ctx;
  const language = lang(ctx);
  const t = copy[language];

  const { phone, intakeId } = await ctx.step(
    "1. Call on /c/demo, phone number, shown link into the intake",
    async () => startAsNewPatient(ctx),
  );

  const agentBubbles = page.locator('[data-testid="turns"] [data-role="agent"]');
  const card = page.locator(`[data-intake="${intakeId}"]:not(section)`);

  await ctx.step("2. the agent greets", async () => {
    await agentBubbles.first().waitFor({ timeout: 20_000 });
    ctx.record("greeting", await agentBubbles.first().textContent());
    await ctx.shot("greeting");
  });

  const { said, pinned } = await ctx.step(
    "2-3. typed answers by topic; body picture: drop a pin, press Done",
    async () => converse(ctx, intakeId),
  );

  ctx.record("agentSaid", said);
  ctx.expect(pinned, "the agent asked for the body picture and a pin was dropped");
  ctx.expect((await card.count()) > 0, "the times were offered");
  ctx.expect(repeatedTopics(said).length === 0, "no intake question was asked twice");

  const topics = said.map((line) => topicOf(line));

  ctx.expect(
    basicTopics.every((topic) => topics.includes(topic)),
    "the new patient was asked name, date of birth, height and weight",
  );
  ctx.expect(
    basicTopics.every((topic) => topics.indexOf(topic) > topics.indexOf("allergies")),
    "the basics come after the medical questions",
  );

  // The clinic's list is open in a second tab before the booking; it must pick it up by itself.
  // (The list, not the calendar: the booked day may fall outside the week the calendar shows.)
  const clinicTab = await ctx.context.newPage();

  await ctx.step("the clinic's list is open in a second tab before the booking", async () => {
    await clinicTab.goto(`${ctx.web}/clinic/appointments`);
    await clinicTab.locator("#clinic-email").fill("staff@demo.tellmed.example");
    await clinicTab
      .locator("#clinic-password")
      .fill(process.env.SEED_STAFF_PASSWORD || "tellmed-demo");
    await clinicTab.locator('form button[type="submit"]').click();
    await clinicTab.locator("#clinic-email").waitFor({ state: "detached", timeout: 15_000 });
  });

  await ctx.step("4. ask for times after 2 p.m.; the card shows them", async () => {
    await card.locator("[data-starts-at]").first().waitFor({ timeout: 20_000 });
    await ctx.shot("times-offered");

    const before = (await slotHours(ctx, intakeId)).map((slot) => slot.iso);
    const line = await typeTurn(ctx, afternoonWish[language]);
    const after = await slotsChanged(ctx, intakeId, before);

    ctx.record("afternoon", { line, after });
    ctx.expect(
      line.includes(afternoonLine[language]),
      `the agent says "${afternoonLine[language]}"`,
    );
    ctx.expect(topicOf(line) === undefined, "no intake question after the offer");
    ctx.expect(
      after.length > 0 && after.every((slot) => slot.hour >= 14),
      "every slot is from 2 p.m.",
    );
    await ctx.shot("times-afternoon");
  });

  await ctx.step("4. pick an afternoon time, see the confirmation", async () => {
    await card.locator("[data-starts-at]").first().click();
    await page.locator(`[data-intake="${intakeId}"][data-booked]`).waitFor({ timeout: 15_000 });
    await page.locator('[data-testid="booked"]').waitFor();
    await ctx.shot("booked");
  });

  await ctx.step("after booking, /c/demo lists the appointment", async () => {
    await ctx.go("/c/demo");
    await page.getByRole("heading", { name: t.mine }).waitFor({ timeout: 15_000 });
    await ctx.shot("entry-appointments");
  });

  const appointment = await ctx.query<{ id: string }>(
    "select id from appointments where intake_id = $1",
    intakeId,
  );
  const appointmentId = appointment[0]?.id ?? "";

  await ctx.step("the clinic tab shows the new booking without a reload", async () => {
    await clinicTab
      .locator(`a[href="/clinic/appointments/${appointmentId}"]`)
      .first()
      .waitFor({ timeout: 20_000 });
    await clinicTab.screenshot({ path: `${ctx.dir}/clinic-tab-refreshed.png` });
    await clinicTab.close();
  });

  await ctx.step(
    "5. the clinic portal: list, then the appointment as the report lands",
    async () => {
      // Signed in already, in the clinic tab (same browser context).
      await ctx.go("/clinic/appointments");

      const link = page.locator(`a[href="/clinic/appointments/${appointmentId}"]`).first();

      await link.waitFor({ timeout: 15_000 });
      await link.scrollIntoViewIfNeeded();
      await ctx.shot("clinic-list");
      await link.click();
      await page.locator('[data-testid="patient-basics"]').waitFor({ timeout: 15_000 });
      await ctx.shot("clinic-patient");
      await page
        .locator('section[data-read-only="true"][data-pins-state]')
        .waitFor({ timeout: 15_000 });
      await page.locator("[data-pin]").first().waitFor({ timeout: 15_000 });

      const pending = await page.locator('[data-testid="report-pending"]').count();

      ctx.record("reportPendingShown", pending > 0);

      if (pending > 0) {
        await page.locator('[data-testid="report-pending"]').scrollIntoViewIfNeeded();
        await ctx.shot("clinic-report-pending");
      }
      // The page asks again every few seconds; the pending line goes once the report is written.
      await page
        .locator('[data-testid="report-pending"]')
        .waitFor({ state: "detached", timeout: 90_000 });
      await page.getByRole("tab").first().scrollIntoViewIfNeeded();
      await ctx.shot("clinic-appointment");
      await page.getByRole("tab").nth(1).click();
      await ctx.shot("clinic-transcript");

      const detail = await ctx.api(`/api/clinic/appointments/${appointmentId}`);

      ctx.record("clinicDetail", detail.body);
      ctx.expect(detail.status === 200, "the clinic reads the appointment");
      const shown = detail.body?.appointment;
      const basicsLine = await page.locator('[data-testid="patient-basics"]').textContent();

      ctx.record("basicsLine", basicsLine);
      ctx.expect(shown?.patientName === expectedBasics.name, "the clinic sees the patient's name");
      ctx.expect(shown?.phone === phone, "the phone stays beside the name");
      ctx.expect(
        shown?.heightCm === expectedBasics.heightCm && shown?.weightKg === expectedBasics.weightKg,
        "the clinic sees height and weight",
      );
      ctx.expect(
        Boolean(
          basicsLine?.includes(phone) && basicsLine.includes("180") && basicsLine.includes("78"),
        ),
        "one line under the name: phone, age, height, weight",
      );
    },
  );

  await ctx.step(
    "the rows: patient, completed intake, turns, pins, appointment, report",
    async () => {
      const patient = await ctx.query<{ id: string; phone: string }>(
        "select p.id, p.phone from patients p join intakes i on i.patient_id = p.id where i.id = $1",
        intakeId,
      );
      const intake = await ctx.query<{
        status: string;
        report: Record<string, unknown> | null;
        summary: string | null;
      }>("select status, report, summary from intakes where id = $1", intakeId);
      const turns = await ctx.query<{ role: string; n: number }>(
        "select role, count(*)::int as n from intake_turns where intake_id = $1 group by role order by role",
        intakeId,
      );
      const pins = await ctx.query(
        "select view, x, y, part_id, layer from intake_pins where intake_id = $1",
        intakeId,
      );
      const appointments = await ctx.query<{ status: string }>(
        "select status, starts_at from appointments where intake_id = $1",
        intakeId,
      );

      const basics = await patientBasics(ctx, intakeId);

      ctx.record("rows", { patient, intake, turns, pins, appointments, basics });
      ctx.expect(
        basics?.name === expectedBasics.name &&
          basics.dateOfBirth === expectedBasics.dateOfBirth &&
          basics.heightCm === expectedBasics.heightCm &&
          basics.weightKg === expectedBasics.weightKg,
        `the patient row holds the basics (${JSON.stringify(basics)})`,
      );
      ctx.expect(patient[0]?.phone === phone, "the intake belongs to the patient with this phone");
      ctx.expect(intake[0]?.status === "completed", "intake status completed");
      ctx.expect(turns.length === 2, "turns by both patient and agent");
      ctx.expect(pins.length === 1, "the one pin is saved");
      ctx.expect(
        appointments.length === 1 && appointments[0]?.status === "booked",
        "one booked appointment",
      );

      const report = intake[0]?.report ?? {};
      const missing = reportKeys.filter((key) => !(key in report));

      ctx.expect(
        missing.length === 0,
        `report has every fixed key (missing: ${missing.join(", ")})`,
      );
      ctx.expect(Boolean(intake[0]?.summary), "a summary is written");
    },
  );
}
