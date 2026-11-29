// Sessions and sign-in: the seeded patient link, and the staff login and logout.
import type { DriveContext } from "../lib/browser.ts";

export default async function signIn(ctx: DriveContext) {
  const { page } = ctx;

  await ctx.step("signed out at first", async () => {
    const patient = await ctx.api("/api/patient/me");
    const staff = await ctx.api("/api/clinic/me");

    ctx.record("signedOut", { patient: patient.status, staff: staff.status });
    ctx.expect(
      patient.status === 401 && staff.status === 401,
      "both /me answer 401 before sign-in",
    );
  });

  await ctx.step("a made-up link is refused", async () => {
    const bad = await ctx.api("/api/patient/link/not-a-real-token");

    ctx.record("badLink", bad.status);
    ctx.expect(bad.status === 401, "an unknown link token answers 401");
  });

  const me = await ctx.step("patient opens the texted link", async () => {
    const patient = await ctx.signInPatient("Sara Yilmaz");

    await page.getByRole("heading", { level: 1 }).waitFor();
    await ctx.shot("patient-landed");

    return patient;
  });

  await ctx.step("the session is the link token, in an httpOnly cookie", async () => {
    const cookie = (await ctx.context.cookies()).find(
      (each: { name: string }) => each.name === "tm_patient",
    );

    ctx.record("patientMe", me);
    ctx.record("patientCookie", {
      httpOnly: cookie?.httpOnly,
      sameSite: cookie?.sameSite,
      expires: cookie?.expires,
    });
    ctx.expect(Boolean(cookie?.httpOnly), "tm_patient is set and httpOnly");
    ctx.expect(page.url().endsWith("/c/demo"), "the link lands on /c/demo");

    const links = await ctx.query<{ count: number }>(
      "select count(*)::int as count from patient_links l join patients p on p.id = l.patient_id where p.name = $1",
      "Sara Yilmaz",
    );

    ctx.record("patientLinkRows", links[0]?.count);
    ctx.expect((links[0]?.count ?? 0) >= 1, "patient_links holds the seeded link's hash");
  });

  await ctx.step("a wrong staff password is refused", async () => {
    await ctx.signInStaff("staff@demo.tellmed.example", "not-the-password", true);
    await ctx.shot("staff-wrong-password");

    const me = await ctx.api("/api/clinic/me");

    ctx.record("wrongPassword", me.status);
    ctx.expect(me.status === 401, "after a wrong password /api/clinic/me still answers 401");
  });

  const sessions = async () =>
    (await ctx.query<{ count: number }>("select count(*)::int as count from staff_sessions"))[0]
      ?.count ?? 0;

  const before = await sessions();

  await ctx.step("staff signs in with the form", async () => {
    const staff = await ctx.signInStaff();
    const after = await sessions();

    ctx.record("staffMe", staff);
    ctx.record("staffSessions", { before, after });
    ctx.expect(staff.email === "staff@demo.tellmed.example", "/api/clinic/me names the demo staff");
    ctx.expect(after === before + 1, "one staff_sessions row was added");
    await ctx.shot("clinic-signed-in");
  });

  await ctx.step("staff signs out", async () => {
    await ctx.signOutStaff();

    const check = await ctx.api("/api/clinic/me");
    const after = await sessions();

    ctx.record("staffLogout", { me: check.status, sessions: after });
    ctx.expect(check.status === 401, "after sign-out /api/clinic/me answers 401");
    ctx.expect(after === before, "the staff_sessions row is gone");
    await ctx.shot("clinic-signed-out");
  });
}
