import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { appointmentDetail, clinicTimezone, upcomingAppointments } from "../clinic/appointments.ts";
import { appointmentsBetween, clinicDoctors, openingHours } from "../clinic/calendar.ts";
import { demoAccount, demoAccounts, demoAccountsOnly } from "../clinic/demo.ts";
import { type MemberRefusal, staffRoles } from "../clinic/memberRules.ts";
import { addMember, changeMember, clinicMembers, memberDoctors } from "../clinic/members.ts";
import {
  clinicSettings,
  clinicTimezones,
  isClinicTimezone,
  saveClinicSettings,
} from "../clinic/settings.ts";
import { staffByEmail } from "../db/sessions.ts";
import { loginFailures, maxEmailLength, reportRetryAllowed } from "../guard/limits.ts";
import { retryStuckReport } from "../intake/report.ts";
import { reportPhase } from "../intake/reportJob.ts";
import {
  checkStaffPassword,
  endStaffSession,
  requireAdmin,
  requireStaff,
  startStaffSession,
} from "../session.ts";
import { isPhone, normalisePhone } from "./patient.ts";

const byId = z.object({ id: z.uuid() });

const newMember = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.email().max(254),
  role: z.enum(staffRoles),
  doctorId: z.uuid().nullish(),
});

const roleChange = z.object({ role: z.enum(staffRoles), doctorId: z.uuid().nullish() });

const settingsBody = z.object({
  name: z.string().trim().min(1).max(120),
  language: z.enum(["de", "en"]),
  phone: z.string().trim().max(40).nullish(),
  timezone: z.string().min(1).max(64),
});

// The email is bounded by the address limit (254), so no key of the failed-login limiter is huge.
const login = z.object({
  email: z.string().min(1).max(maxEmailLength),
  password: z.string().min(1).max(1024),
});

const week = z.object({
  from: z.iso.date(),
  days: z.coerce.number().int().min(1).max(14).default(7),
});

/** The clinic portal: staff sign-in, appointments, reports (task 8). */
export const clinic = new Hono()
  .post("/login", zValidator("json", login), async (c) => {
    const { email, password } = c.req.valid("json");
    // Failed attempts per address and email (guard/limits.ts): counted before the password is
    // checked, given back when it was right. The address limit is in app.ts.
    const attempt = loginFailures.begin(c, email);

    if ("refused" in attempt) return attempt.refused;

    const found = await staffByEmail(email);
    // The same scrypt work with or without an account (no timing difference).
    const right = await checkStaffPassword(password, found?.passwordHash);

    if (!found || !right) return c.json({ error: "wrong email or password" }, 401);

    loginFailures.succeeded(c, email, attempt.at);
    await startStaffSession(c, found.id);

    const { passwordHash: _, ...staff } = found;

    return c.json(staff);
  })
  // The demo account switcher (clinic/demo.ts): 404 unless DEMO_ACCOUNTS=true, and only ever the
  // accounts of the clinic `demo`. The result is the same staff session a password login starts.
  .get("/demo-accounts", demoAccountsOnly, async (c) => c.json({ accounts: await demoAccounts() }))
  .post("/demo-login", demoAccountsOnly, zValidator("json", byId), async (c) => {
    const account = await demoAccount(c.req.valid("json").id);

    if (!account) return c.json({ error: "not found" }, 404);

    await startStaffSession(c, account.id);

    return c.json(account);
  })
  .post("/logout", async (c) => {
    await endStaffSession(c);

    return c.json({ ok: true });
  })
  .get("/me", requireStaff, (c) => c.json(c.var.staff))
  .get("/appointments", requireStaff, async (c) => {
    const { clinicId } = c.var.staff;

    const [appointments, timezone] = await Promise.all([
      upcomingAppointments(clinicId, c.var.staff),
      clinicTimezone(clinicId),
    ]);

    return c.json({ timezone, appointments });
  })
  .get("/doctors", requireStaff, async (c) => {
    const { clinicId } = c.var.staff;

    const [doctors, timezone] = await Promise.all([
      clinicDoctors(clinicId, c.var.staff),
      clinicTimezone(clinicId),
    ]);

    return c.json({ timezone, doctors });
  })
  .get("/calendar", requireStaff, zValidator("query", week), async (c) => {
    const { clinicId } = c.var.staff;
    const { from, days } = c.req.valid("query");

    const [appointments, hours, timezone] = await Promise.all([
      appointmentsBetween(clinicId, from, days, c.var.staff),
      openingHours(clinicId, c.var.staff),
      clinicTimezone(clinicId),
    ]);

    return c.json({ timezone, from, days, hours, appointments });
  })
  .get("/appointments/:id", requireStaff, zValidator("param", byId), async (c) => {
    const { clinicId } = c.var.staff;

    const [appointment, timezone] = await Promise.all([
      appointmentDetail(clinicId, c.req.valid("param").id, c.var.staff),
      clinicTimezone(clinicId),
    ]);

    // Another clinic's appointment, or one this account may not see (clinic/access.ts): 404
    // before anything else happens.
    if (!appointment) return c.json({ error: "appointment not found" }, 404);

    // A report that never came (its job failed or never started) is tried again; the claim
    // keeps it to one job a minute, only for intakes completed over a minute ago, and
    // `reportRetryAllowed` to six restarts an hour per intake, however often this is read.
    const { intakeId, intakeStatus, report } = appointment;
    const owed = intakeStatus && reportPhase(intakeStatus, report !== null) === "owed";

    if (appointment.clinical && intakeId && owed && reportRetryAllowed(intakeId)) {
      retryStuckReport(intakeId);
    }

    return c.json({ timezone, appointment });
  })
  // Members and Settings, for the clinic's admin only (403 for reception and doctors). Each
  // works on the signed-in admin's own clinic; no clinic id comes from the client.
  .get("/members", requireStaff, requireAdmin, async (c) => {
    const { clinicId, id } = c.var.staff;

    const [members, doctors] = await Promise.all([
      clinicMembers(clinicId),
      memberDoctors(clinicId),
    ]);

    return c.json({ you: id, members, doctors });
  })
  .post("/members", requireStaff, requireAdmin, zValidator("json", newMember), async (c) => {
    const { clinicId, id } = c.var.staff;
    const result = await addMember(clinicId, id, c.req.valid("json"));

    if (result.kind === "email_taken") {
      return c.json({ error: "this email can't be used", code: "email_taken" as const }, 409);
    }

    if (result.kind === "refused") return c.json(...refused(result.refusal));

    return c.json({ member: result.member, password: result.password }, 201);
  })
  .patch(
    "/members/:id",
    requireStaff,
    requireAdmin,
    zValidator("param", byId),
    zValidator("json", roleChange),
    async (c) => {
      const { clinicId, id } = c.var.staff;
      const change = { kind: "role", ...c.req.valid("json") } as const;
      const result = await changeMember(clinicId, id, c.req.valid("param").id, change);

      if (result.kind === "not_found") return c.json(memberNotFound, 404);

      if (result.kind === "refused") return c.json(...refused(result.refusal));

      return c.json({ member: result.member });
    },
  )
  .delete("/members/:id", requireStaff, requireAdmin, zValidator("param", byId), async (c) => {
    const { clinicId, id } = c.var.staff;
    const result = await changeMember(clinicId, id, c.req.valid("param").id, { kind: "remove" });

    if (result.kind === "not_found") return c.json(memberNotFound, 404);

    if (result.kind === "refused") return c.json(...refused(result.refusal));

    return c.json({ ok: true });
  })
  .get("/settings", requireStaff, requireAdmin, async (c) => {
    const settings = await clinicSettings(c.var.staff.clinicId);

    if (!settings) return c.json({ error: "clinic not found" }, 404);

    return c.json({ settings, timezones: clinicTimezones });
  })
  .put("/settings", requireStaff, requireAdmin, zValidator("json", settingsBody), async (c) => {
    const body = c.req.valid("json");
    const phone = body.phone ? normalisePhone(body.phone) : null;

    if (phone !== null && !isPhone(phone)) {
      return c.json({ error: "phone number not in international format", code: "phone" }, 400);
    }

    if (!isClinicTimezone(body.timezone)) {
      return c.json({ error: "unknown time zone", code: "timezone" }, 400);
    }

    const settings = await saveClinicSettings(c.var.staff.clinicId, { ...body, phone });

    if (!settings) return c.json({ error: "clinic not found" }, 404);

    return c.json({ settings, timezones: clinicTimezones });
  });

const memberNotFound = { error: "member not found" } as const;

/** A rule that the signed-in account itself no longer passes is a 403; the others are 409. */
function refused(refusal: MemberRefusal) {
  return [{ error: "refused", code: refusal }, refusal === "not_admin" ? 403 : 409] as const;
}
