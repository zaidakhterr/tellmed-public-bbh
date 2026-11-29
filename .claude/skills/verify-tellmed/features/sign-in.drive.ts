// Sessions and sign-in: the seeded patient link starts a session, the details card, renewal,
// sign-out, an expired link; and the staff login and logout.
import { createHash } from "node:crypto";
import type { DriveContext } from "../lib/browser.ts";
import { fakePhone, lang } from "../lib/patient.ts";

const sha256 = (token: string) => createHash("sha256").update(token).digest("hex");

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

  // This drive's own session (other drives sign the same patient in): its row by the cookie's hash.
  const sessionRows = async (token: string) =>
    ctx.query<{ expiresInDays: number; lastSeenAgoHours: number }>(
      `select extract(epoch from expires_at - now()) / 86400 as "expiresInDays",
              extract(epoch from now() - last_seen_at) / 3600 as "lastSeenAgoHours"
       from patient_sessions where token_hash = $1`,
      sha256(token),
    );

  const cookieValue = async () =>
    (await ctx.context.cookies()).find((each: { name: string }) => each.name === "tm_patient");

  const session = await ctx.step("the link starts a session of its own, for 90 days", async () => {
    const cookie = await cookieValue();
    const link = ctx.run.links["Sara Yilmaz"] ?? "";
    const rows = await sessionRows(cookie?.value ?? "");

    ctx.record("patientMe", me);
    ctx.record("patientCookie", {
      httpOnly: cookie?.httpOnly,
      sameSite: cookie?.sameSite,
      days: cookie ? Math.round((cookie.expires * 1000 - Date.now()) / 86_400_000) : undefined,
    });
    ctx.record("patientSessions", rows);
    ctx.expect(Boolean(cookie?.httpOnly), "tm_patient is set and httpOnly");
    ctx.expect(cookie?.sameSite === "Lax", "tm_patient is SameSite Lax");
    ctx.expect(
      Boolean(cookie?.value) && !link.endsWith(`/${cookie?.value}`),
      "the cookie is a session token, not the link's token",
    );
    ctx.expect(page.url().endsWith("/c/demo"), "the link lands on /c/demo");
    ctx.expect(
      rows.length === 1 && rows.every((row) => row.expiresInDays > 89.9),
      "patient_sessions holds a row that ends in 90 days",
    );

    return cookie?.value ?? "";
  });

  await ctx.step("the call screen shows the patient's details", async () => {
    const [expected] = await ctx.query<{ age: number }>(
      `select extract(year from age((now() at time zone c.timezone)::date, p.date_of_birth))::int as age
       from patients p join clinics c on c.id = p.clinic_id where p.name = $1`,
      "Sara Yilmaz",
    );
    const card = page.getByTestId("your-details");

    await card.waitFor();
    await card.scrollIntoViewIfNeeded();

    const name = await page.getByTestId("detail-name").textContent();
    const age = await page.getByTestId("detail-age").textContent();
    const born = await page.getByTestId("detail-date-of-birth").count();

    ctx.record("details", { name, age, born, expectedAge: expected?.age });
    ctx.expect(name?.includes("Sara Yilmaz") === true, "the card names Sara Yilmaz");
    ctx.expect(
      expected !== undefined && age?.includes(String(expected.age)) === true,
      "the card's age is the one worked out from the date of birth",
    );
    ctx.expect(born === 1, "the card shows the date of birth");
    ctx.expect((await page.getByTestId("sign-out").count()) === 1, "the card has Sign out");
    await ctx.shot("details-card");
  });

  await ctx.step("a reload keeps the patient signed in", async () => {
    await page.reload();
    await page.getByTestId("your-details").waitFor();

    const again = await ctx.api("/api/patient/me");

    ctx.expect(again.status === 200, "/api/patient/me still answers 200 after a reload");
  });

  await ctx.step("a use more than a day after the last renewal renews the session", async () => {
    await ctx.query(
      `update patient_sessions set last_seen_at = now() - interval '2 days',
              expires_at = now() + interval '10 days'
       where token_hash = $1`,
      sha256(session),
    );

    const renewed = await ctx.api("/api/patient/me");
    const rows = await sessionRows(session);

    ctx.record("renewed", {
      status: renewed.status,
      setCookie: Boolean(renewed.headers["set-cookie"]),
      rows,
    });
    ctx.expect(renewed.status === 200, "an aged session still signs in");
    ctx.expect(Boolean(renewed.headers["set-cookie"]), "the renewal sets the cookie again");
    ctx.expect(
      rows.length === 1 &&
        rows.every((row) => row.expiresInDays > 89.9 && row.lastSeenAgoHours < 1),
      "the session ends 90 days from now again",
    );
  });

  await ctx.step("Sign out ends the session", async () => {
    await page.getByTestId("sign-out").click();
    await page.getByTestId("your-details").waitFor({ state: "detached" });
    await page.locator('[data-testid="call"]').waitFor();
    await ctx.shot("signed-out");

    const after = await ctx.api("/api/patient/me");
    const rows = await sessionRows(session);

    ctx.record("signedOutMe", after.status);
    ctx.expect(after.status === 401, "after sign-out /api/patient/me answers 401");
    ctx.expect(rows.length === 0, "the patient_sessions row is gone");

    await page.reload();
    await page.locator('[data-testid="call"]').waitFor();
    ctx.expect(
      (await page.getByTestId("your-details").count()) === 0,
      "after a reload the screen is still signed out",
    );
  });

  await ctx.step("the old cookie value no longer signs in", async () => {
    await ctx.context.addCookies([{ name: "tm_patient", value: session, url: ctx.web }]);

    const replay = await ctx.api("/api/patient/me");

    ctx.record("replayedCookie", replay.status);
    ctx.expect(replay.status === 401, "the signed-out session's cookie answers 401");
    await ctx.context.clearCookies();
  });

  await ctx.step("a link can be opened twice, then expires after 30 minutes", async () => {
    const health = await ctx.api("/api/health");

    // A made-up number must never get a real text.
    if (health.body?.partners?.vonage !== false) throw new Error("Vonage is configured");

    const started = await ctx.api("/api/patient/start", "POST", {
      slug: "demo",
      phone: fakePhone(),
      language: lang(ctx),
    });
    const link: string = started.body?.link ?? "";
    const token = link.split("/").at(-1) ?? "";
    const [made] = await ctx.query<{ minutes: number }>(
      `select round(extract(epoch from expires_at - created_at) / 60)::int as minutes
       from patient_links where token_hash = $1`,
      sha256(token),
    );

    // A message app's preview, then the patient's tap.
    const first = await ctx.api(link);
    const second = await ctx.api(link);

    ctx.record("freshLink", { minutes: made?.minutes, first: first.status, second: second.status });
    ctx.expect(made?.minutes === 30, "a link from /start is good for 30 minutes");
    ctx.expect(
      first.status === 302 && second.status === 302 && second.headers.location === "/c/demo",
      "the link signs in twice in a row",
    );

    // A cookie from before sessions held the link's own token: it counts as signed out.
    await ctx.context.clearCookies();
    await ctx.context.addCookies([{ name: "tm_patient", value: token, url: ctx.web }]);

    const oldStyle = await ctx.api("/api/patient/me");

    ctx.record("linkTokenAsCookie", oldStyle.status);
    ctx.expect(oldStyle.status === 401, "a link token as the cookie does not sign in");
    await ctx.context.clearCookies();

    await ctx.query(
      `update patient_links set expires_at = now() - interval '1 minute' where token_hash = $1`,
      sha256(token),
    );

    const expired = await ctx.api(link);

    ctx.record("expiredLink", { status: expired.status, location: expired.headers.location });
    ctx.expect(
      expired.status === 302 && expired.headers.location === "/c/demo?link=expired",
      "an expired link goes back to the call screen with the marker",
    );
    ctx.expect(!expired.headers["set-cookie"], "an expired link sets no cookie");

    await page.goto(`${ctx.web}${link}`);
    await page.getByTestId("link-expired").waitFor();
    ctx.expect(page.url().endsWith("/c/demo"), "the marker leaves the address");
    ctx.expect((await page.getByTestId("your-details").count()) === 0, "signed out");
    await ctx.shot("link-expired");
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
