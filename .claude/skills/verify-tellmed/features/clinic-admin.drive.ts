// Members and Settings for the clinic's admin: add a reception member and sign in as it with the
// shown password, the 403s for a non-admin, role changes in the row's select (a doctor, a refusal,
// admin), the own row's disabled select, the last-admin and self rules, removal
// (its session ends), another clinic's account (404), and renaming the clinic and back.
// Language-aware: it matches test handles and data attributes only, never copy.
import type { DriveContext } from "../lib/browser.ts";

const adminAccount = "5eed0000-0000-4000-8000-000700000002";
const brandtAccount = "5eed0000-0000-4000-8000-000700000011";
const brandtDoctor = "5eed0000-0000-4000-8000-000300000001";

type Settings = { name: string; language: string; phone: string | null; timezone: string };

export default async function clinicAdmin(ctx: DriveContext) {
  const { page } = ctx;
  const tag = Date.now().toString(36);
  const email = `r11-${tag}@demo.tellmed.example`;
  const memberName = `Testempfang ${tag}`;
  let memberId: string | undefined;
  let memberCookie: string | undefined;
  let password = "";
  let tempDoctor: string | undefined;
  let goneDoctor: string | undefined;
  let original: Settings | undefined;

  const wide = () => page.setViewportSize({ width: 1280, height: 900 });
  const phone = () => page.setViewportSize({ width: 390, height: 844 });

  async function switchTo(account: string, role: string) {
    const login = page.waitForResponse((r) => r.url().endsWith("/api/clinic/demo-login"));

    await page.getByTestId("demo-switcher").click();
    await page.locator(`[data-account="${account}"]`).click();
    ctx.expect((await login).status() === 200, "demo-login answers 200");
    await page
      .locator(`[data-testid="signed-in-account"][data-role="${role}"]`)
      .waitFor({ state: "attached" });
  }

  const row = (id: string) => page.locator(`[data-member="${id}"]`);

  async function openMembers() {
    await page.locator('aside a[href="/clinic/members"]').click();
    await page.waitForURL("**/clinic/members");
    await page.getByTestId("members").waitFor();
  }

  try {
    await ctx.step(
      "the admin (Demo switcher) sees Members and Settings in the sidebar",
      async () => {
        await wide();
        await ctx.go("/clinic");
        await page.getByTestId("demo-switcher").waitFor();
        await switchTo(adminAccount, "admin");
        await page.locator('aside a[href="/clinic/settings"]').waitFor();
        await openMembers();

        const list = await ctx.api("/api/clinic/members");

        ctx.record("membersBefore", list.body);
        ctx.expect(list.status === 200, "the members list answers 200 for the admin");
        ctx.expect(list.body?.you === adminAccount, "`you` is the admin's account");
        ctx.expect(list.body?.members?.length === 6, "the seed's six accounts are listed");
        ctx.expect(
          list.body?.members?.find((m: { id: string }) => m.id === brandtAccount)?.doctorId ===
            brandtDoctor,
          "Dr. Brandt's account names her doctor",
        );
        await row(adminAccount).waitFor();
        await ctx.shot("members-wide");
        await phone();
        await ctx.shot("members-phone");
        await wide();
      },
    );

    await ctx.step("add a reception member; the first password is shown once", async () => {
      await page.getByTestId("add-member").click();
      await page.locator("#member-name").fill(memberName);
      await page.locator("#member-email").fill(email);
      await ctx.shot("add-member-form");
      await phone();
      await ctx.shot("add-member-form-phone");
      await wide();

      // The dialog's own selects: Doctor shows the doctor picker, then back to reception.
      const dialog = page.getByTestId("add-member-dialog");

      await dialog.getByTestId("role-select").selectOption("doctor");
      // Every seeded doctor has an account, so the dialog says so in place of the doctor picker.
      await dialog.getByTestId("no-free-doctor").waitFor();
      await ctx.shot("add-member-doctor");
      await dialog.getByTestId("role-select").selectOption("reception");

      const added = page.waitForResponse(
        (r) => r.url().endsWith("/api/clinic/members") && r.request().method() === "POST",
      );

      await page.getByTestId("add-member-submit").click();
      ctx.expect((await added).status() === 201, "adding answers 201");

      const field = page.getByTestId("new-password");

      await field.waitFor();
      // The form's dialog fades out as this one fades in; shoot once it is gone.
      await page.getByTestId("add-member-dialog").waitFor({ state: "detached" });
      await page.waitForTimeout(300);

      password = await field.inputValue();

      ctx.expect(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/.test(password), "a 12-character password");
      await ctx.shot("added-password-wide");
      await phone();
      await ctx.shot("added-password-phone");
      await wide();
      await page.getByTestId("new-password-done").click();

      const [stored] = await ctx.query<{ id: string; role: string; hash: string; clinic: string }>(
        `select s.id::text, s.role, s.password_hash as hash, c.slug as clinic
         from staff s join clinics c on c.id = s.clinic_id where s.email = $1`,
        email,
      );

      memberId = stored?.id;
      ctx.record("added", { id: stored?.id, role: stored?.role, clinic: stored?.clinic });
      ctx.expect(
        stored?.role === "reception" && stored.clinic === "demo",
        "a reception row in demo",
      );
      ctx.expect(
        Boolean(stored?.hash.startsWith("scrypt$")) && !stored?.hash.includes(password),
        "only a scrypt hash of the password is stored",
      );
      await row(memberId ?? "").waitFor();
    });

    await ctx.step("a taken email or doctor is refused", async () => {
      const again = await ctx.api("/api/clinic/members", "POST", {
        name: "Again",
        email: email.toUpperCase(),
        role: "reception",
      });
      const seeded = await ctx.api("/api/clinic/members", "POST", {
        name: "Again",
        email: "admin@demo.tellmed.example",
        role: "admin",
      });
      const doctor = await ctx.api("/api/clinic/members", "POST", {
        name: "Again",
        email: `r11-${tag}-doctor@demo.tellmed.example`,
        role: "doctor",
        doctorId: brandtDoctor,
      });

      ctx.record("refusedAdds", {
        again: [again.status, again.body],
        seeded: [seeded.status, seeded.body],
        doctor: [doctor.status, doctor.body],
      });
      ctx.expect(again.status === 409 && again.body?.code === "email_taken", "same email: 409");
      ctx.expect(
        seeded.status === 409 && seeded.body?.error === again.body?.error,
        "another account's email: the same 409 and message",
      );
      ctx.expect(doctor.status === 409 && doctor.body?.code === "doctor_taken", "doctor taken");
    });

    await ctx.step("the new member signs in with the form and the shown password", async () => {
      await ctx.signOutStaff();

      const me = await ctx.signInStaff(email, password);

      ctx.record("memberMe", me);
      ctx.expect(me?.id === memberId && me?.role === "reception", "signed in as the member");

      const cookies = await ctx.context.cookies();

      memberCookie = cookies.find((c: { name: string }) => c.name === "tm_staff")?.value;
      ctx.expect(Boolean(memberCookie), "the member has a staff cookie");
    });

    await ctx.step("a reception member sees no Members entry and gets 403", async () => {
      await page.locator('aside a[href="/clinic"]').first().waitFor();
      ctx.expect(
        (await page.locator('a[href="/clinic/members"], a[href="/clinic/settings"]').count()) === 0,
        "no Members or Settings link",
      );
      await ctx.shot("member-sidebar");

      const answers = {
        list: (await ctx.api("/api/clinic/members")).status,
        add: (await ctx.api("/api/clinic/members", "POST", { bad: true })).status,
        change: (await ctx.api(`/api/clinic/members/${adminAccount}`, "PATCH", { role: "doctor" }))
          .status,
        remove: (await ctx.api(`/api/clinic/members/${adminAccount}`, "DELETE")).status,
        settings: (await ctx.api("/api/clinic/settings")).status,
        save: (await ctx.api("/api/clinic/settings", "PUT", { name: "x" })).status,
      };

      ctx.record("receptionAnswers", answers);
      ctx.expect(
        Object.values(answers).every((status) => status === 403),
        `every admin route answers 403: ${JSON.stringify(answers)}`,
      );

      await ctx.go("/clinic/members");
      await page.getByTestId("admins-only").waitFor();
      await ctx.shot("member-admins-only");
    });

    await ctx.step("a doctor account gets 403 too", async () => {
      await switchTo(brandtAccount, "doctor");

      const list = await ctx.api("/api/clinic/members");
      const settings = await ctx.api("/api/clinic/settings");

      ctx.record("doctorAnswers", { list: list.status, settings: settings.status });
      ctx.expect(list.status === 403 && settings.status === 403, "403 for a doctor");
    });

    await ctx.step("the only admin can't remove or demote themselves", async () => {
      await switchTo(adminAccount, "admin");
      await openMembers();

      const own = row(adminAccount).getByTestId("role-select");

      ctx.expect(await own.isDisabled(), "the admin's own role select is disabled");
      ctx.expect((await own.inputValue()) === "admin", "it shows admin");
      await row(adminAccount).getByTestId("remove-member").click();

      const refused = page.waitForResponse((r) => r.request().method() === "DELETE");

      await page.getByTestId("remove-member-confirm").click();

      const answer = await refused;

      ctx.expect(answer.status() === 409, "removing oneself answers 409");
      ctx.expect((await answer.json())?.code === "last_admin", "code last_admin");
      await page.getByTestId("refusal").waitFor();
      await ctx.shot("refused-removal-wide");
      await phone();
      await ctx.shot("refused-removal-phone");
      await wide();
      await page.keyboard.press("Escape");

      const demote = await ctx.api(`/api/clinic/members/${adminAccount}`, "PATCH", {
        role: "reception",
      });

      ctx.record("lastAdminDemote", demote);
      ctx.expect(demote.status === 409 && demote.body?.code === "last_admin", "demote: last_admin");
    });

    await ctx.step("a doctor gone meanwhile is refused; the row's select goes back", async () => {
      // Two doctors of its own: every seeded doctor has an account, and clinic-portal reads those.
      const inserted = await ctx.query<{ id: string }>(
        `insert into doctors (clinic_id, name) select id, unnest($1::text[]) from clinics
         where slug = 'demo' returning id::text`,
        [`Dr. Test ${tag}`, `Dr. Gone ${tag}`],
      );

      tempDoctor = inserted[0]?.id;
      goneDoctor = inserted[1]?.id;
      await ctx.go("/clinic/members");

      const member = row(memberId ?? "");
      const patches: string[] = [];

      page.on("request", (r) => {
        if (r.method() === "PATCH") patches.push(r.url());
      });
      await member.getByTestId("role-select").selectOption("doctor");
      await member.getByTestId("doctor-select").waitFor();
      ctx.expect(patches.length === 0, "picking Doctor alone saves nothing");
      ctx.expect(
        (await member.getByTestId("doctor-select").inputValue()) === "",
        "the doctor select asks for a doctor",
      );
      await ctx.shot("member-to-doctor-wide");
      await phone();
      await ctx.shot("member-to-doctor-phone");
      await wide();

      // The doctor is deleted while the page still offers it.
      await ctx.query("delete from doctors where id = $1", goneDoctor);
      goneDoctor = undefined;

      const refused = page.waitForResponse((r) => r.request().method() === "PATCH");

      await member.getByTestId("doctor-select").selectOption(inserted[1]?.id ?? "");

      const answer = await refused;

      ctx.expect(answer.status() === 409, "the change answers 409");
      ctx.expect((await answer.json())?.code === "doctor_unknown", "code doctor_unknown");
      await page.locator("[data-sonner-toast][data-type=error]").waitFor();
      // Let the toast finish easing in.
      await page.waitForTimeout(500);
      await ctx.shot("refused-role-change");
      ctx.expect(
        (await member.getByTestId("role-select").inputValue()) === "reception",
        "the row's select is back on reception",
      );
      ctx.expect(
        (await member.getByTestId("doctor-select").count()) === 0,
        "the doctor select is gone",
      );

      const [stored] = await ctx.query<{ role: string }>(
        "select role from staff where id = $1",
        memberId,
      );

      ctx.expect(stored?.role === "reception", "the row is still reception");
    });

    await ctx.step("the admin makes the member a doctor account in the row", async () => {
      await ctx.go("/clinic/members");

      const member = row(memberId ?? "");

      await member.getByTestId("role-select").selectOption("doctor");

      const saved = page.waitForResponse((r) => r.request().method() === "PATCH");

      await member.getByTestId("doctor-select").selectOption(tempDoctor ?? "");
      ctx.expect((await saved).status() === 200, "the change answers 200");
      await page.locator(`[data-member="${memberId}"][data-role="doctor"]`).waitFor();
      // A doctor account keeps its doctor: no second select, and the row names the doctor
      // because the account's name is another one.
      ctx.expect(
        (await row(memberId ?? "")
          .getByTestId("doctor-select")
          .count()) === 0,
        "a doctor account's row has no doctor select",
      );
      ctx.expect(
        (
          await row(memberId ?? "")
            .getByTestId("member-doctor")
            .textContent()
        )?.includes("Dr. Test") === true,
        "the row names the doctor whose appointments the account sees",
      );
      ctx.expect(
        (await page
          .locator('[data-email="demir@demo.tellmed.example"] [data-testid="member-doctor"]')
          .count()) === 0,
        "an account named like its doctor doesn't repeat the name",
      );

      const [stored] = await ctx.query<{ role: string; doctorId: string | null }>(
        `select role, doctor_id::text as "doctorId" from staff where id = $1`,
        memberId,
      );

      ctx.record("toDoctor", stored);
      ctx.expect(
        stored?.role === "doctor" && stored.doctorId === tempDoctor,
        "the row is a doctor account linked to that doctor",
      );
      await ctx.shot("member-doctor");
    });

    await ctx.step("the admin makes the member an admin in the row", async () => {
      // The member's own session, kept from its sign-in: the role is read on every request.
      const asMember = (path: string) =>
        fetch(`${ctx.web}${path}`, { headers: { cookie: `tm_staff=${memberCookie}` } });
      const before = await asMember("/api/clinic/members");

      ctx.record("memberSessionBefore", before.status);
      ctx.expect(before.status === 403, `as a doctor the session gets 403, got ${before.status}`);

      const saved = page.waitForResponse((r) => r.request().method() === "PATCH");

      await row(memberId ?? "")
        .getByTestId("role-select")
        .selectOption("admin");
      ctx.expect((await saved).status() === 200, "the change answers 200");
      await page.locator(`[data-member="${memberId}"][data-role="admin"]`).waitFor();
      ctx.expect(
        (await row(memberId ?? "")
          .getByTestId("doctor-select")
          .count()) === 0,
        "no doctor select for an admin",
      );

      const [stored] = await ctx.query<{ role: string; doctorId: string | null }>(
        `select role, doctor_id::text as "doctorId" from staff where id = $1`,
        memberId,
      );

      ctx.record("promoted", stored);
      ctx.expect(
        stored?.role === "admin" && stored.doctorId === null,
        "the row is admin now, with no doctor link",
      );
      const after = await asMember("/api/clinic/members");
      const me = await (await asMember("/api/clinic/me")).json();

      ctx.record("memberSessionAfter", { members: after.status, role: me?.role });
      ctx.expect(after.status === 200, `the same session gets Members now, got ${after.status}`);
      ctx.expect(me?.role === "admin", "and /me says admin");
      await ctx.shot("member-promoted");
    });

    await ctx.step(
      "with two admins, the admin still can't remove or demote themselves",
      async () => {
        const remove = await ctx.api(`/api/clinic/members/${adminAccount}`, "DELETE");
        const demote = await ctx.api(`/api/clinic/members/${adminAccount}`, "PATCH", {
          role: "doctor",
          doctorId: brandtDoctor,
        });

        ctx.record("selfRefusals", { remove, demote });
        ctx.expect(remove.status === 409 && remove.body?.code === "self", "remove self: 409 self");
        ctx.expect(demote.status === 409 && demote.body?.code === "self", "demote self: 409 self");

        const [still] = await ctx.query<{ role: string }>(
          "select role from staff where id = $1",
          adminAccount,
        );

        ctx.expect(still?.role === "admin", "the admin row is unchanged");
      },
    );

    await ctx.step("another clinic's account answers 404 and is untouched", async () => {
      const { hashPassword } = await import("../../../../apps/server/src/session.ts");
      const [clinic] = await ctx.query<{ id: string }>(
        `insert into clinics (slug, name) values ($1, 'Other test clinic') returning id::text`,
        `other-r11-${tag}`,
      );
      const [other] = await ctx.query<{ id: string }>(
        `insert into staff (clinic_id, email, password_hash, name) values ($1, $2, $3, 'Other staff')
         returning id::text`,
        clinic?.id ?? "",
        `staff-r11-${tag}@other.tellmed.example`,
        await hashPassword(`other-${tag}`),
      );
      const change = await ctx.api(`/api/clinic/members/${other?.id}`, "PATCH", { role: "admin" });
      const remove = await ctx.api(`/api/clinic/members/${other?.id}`, "DELETE");
      const list = await ctx.api("/api/clinic/members");
      const [still] = await ctx.query<{ role: string }>(
        "select role from staff where id = $1",
        other?.id,
      );

      // Adding an account with the other clinic's email looks like a success and creates
      // nothing: the admin can't tell which addresses another clinic uses.
      const otherEmail = `staff-r11-${tag}@other.tellmed.example`;
      const added = await ctx.api("/api/clinic/members", "POST", {
        name: "Probe",
        email: otherEmail.toUpperCase(),
        role: "reception",
      });
      const holders = await ctx.query<{ clinicId: string }>(
        `select clinic_id::text as "clinicId" from staff where email = $1`,
        otherEmail,
      );
      const listAfter = await ctx.api("/api/clinic/members");

      ctx.record("otherEmail", { status: added.status, body: added.body, holders });
      ctx.expect(added.status === 201, `another clinic's email answers 201, got ${added.status}`);
      ctx.expect(
        /^[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}$/.test(added.body?.password),
        "with a first password, as a new account",
      );
      ctx.expect(
        added.body?.member?.email === otherEmail && added.body?.member?.role === "reception",
        "and the member as sent",
      );
      ctx.expect(
        holders.length === 1 && holders[0]?.clinicId === clinic?.id,
        "nothing was created: the email is still only the other clinic's",
      );
      ctx.expect(
        listAfter.body?.members?.length === list.body?.members?.length,
        "the clinic's list is unchanged",
      );

      ctx.record("otherClinic", { change: change.status, remove: remove.status, still });
      ctx.expect(change.status === 404 && remove.status === 404, "404 for another clinic's id");
      ctx.expect(still?.role === "reception", "the other clinic's row is unchanged");
      ctx.expect(
        !list.body?.members?.some((m: { id: string }) => m.id === other?.id),
        "it is not in the list",
      );
    });

    await ctx.step(
      "the admin removes the member: the row is gone and its session ends",
      async () => {
        const before = await ctx.query<{ n: number }>(
          "select count(*)::int as n from staff_sessions where staff_id = $1",
          memberId,
        );

        // The member's calendar stays open in a second browser while the admin removes it.
        const watcher = await ctx.context.browser()?.newContext({
          viewport: { width: 1280, height: 900 },
        });

        if (!watcher) throw new Error("no second browser context");

        await watcher.addCookies([{ name: "tm_staff", value: memberCookie ?? "", url: ctx.web }]);

        const memberPage = await watcher.newPage();

        await memberPage.goto(`${ctx.web}/clinic`);
        await memberPage.locator("[data-appointment]").first().waitFor({ timeout: 15_000 });

        const title =
          (await memberPage.locator("[data-appointment]").first().getAttribute("title")) ?? "";
        // "09:20 Anna Weber, Dr. Brandt": the patient's name.
        const patientName = title.slice(title.indexOf(" ") + 1, title.lastIndexOf(","));
        const blocksBefore = await memberPage.locator("[data-appointment]").count();

        ctx.expect(patientName.length > 0, "the member's calendar shows a patient's name");

        await row(memberId ?? "")
          .getByTestId("remove-member")
          .click();
        await page.getByTestId("remove-member-dialog").waitFor();
        await ctx.shot("remove-confirm");

        const removed = page.waitForResponse((r) => r.request().method() === "DELETE");

        await page.getByTestId("remove-member-confirm").click();
        ctx.expect((await removed).status() === 200, "removing answers 200");
        await row(memberId ?? "").waitFor({ state: "detached" });

        const rows = await ctx.query("select id from staff where id = $1", memberId);
        const sessions = await ctx.query<{ n: number }>(
          "select count(*)::int as n from staff_sessions where staff_id = $1",
          memberId,
        );
        const oldSession = await fetch(`${ctx.web}/api/clinic/me`, {
          headers: { cookie: `tm_staff=${memberCookie}` },
        });

        ctx.record("removed", {
          sessionsBefore: before[0]?.n,
          rows: rows.length,
          sessionsAfter: sessions[0]?.n,
          oldSession: oldSession.status,
        });
        ctx.expect((before[0]?.n ?? 0) > 0, "the member had a session");
        ctx.expect(rows.length === 0, "the staff row is gone");
        ctx.expect(sessions[0]?.n === 0, "its sessions are gone");
        ctx.expect(oldSession.status === 401, "the member's cookie answers 401 now");

        // Within one poll (5 s) the open calendar drops every patient and shows the sign-in form.
        const removedAt = Date.now();

        try {
          await memberPage.locator("#clinic-email").waitFor({ timeout: 8_000 });

          const dropped = Date.now() - removedAt;
          const blocksAfter = await memberPage.locator("[data-appointment]").count();
          const text = await memberPage.locator("body").innerText();

          ctx.record("revokedCalendar", { blocksBefore, blocksAfter, dropped, patientName });
          ctx.expect(blocksAfter === 0, "no appointment block is left on the member's page");
          ctx.expect(!text.includes(patientName), "the patient's name is gone from the page");
          await memberPage.screenshot({ path: `${ctx.dir}/revoked-calendar.png` });
        } finally {
          await watcher.close();
        }
        memberId = undefined;
        await ctx.shot("member-removed");
      },
    );

    await ctx.step("Settings: rename the clinic; the sidebar and /c/demo show it", async () => {
      await page.locator('aside a[href="/clinic/settings"]').click();
      await page.waitForURL("**/clinic/settings");
      await page.getByTestId("settings-form").waitFor();

      const loaded = await ctx.api("/api/clinic/settings");

      original = loaded.body?.settings;
      ctx.record("settingsBefore", loaded.body);
      ctx.expect(
        (await page.getByTestId("patient-address").inputValue()).endsWith("/c/demo"),
        "the patient address is /c/demo",
      );
      // The removal's toast would show in the shots.
      await page.waitForFunction(() => !document.querySelector("[data-sonner-toast]"), null, {
        timeout: 15_000,
      });
      await ctx.shot("settings-wide");
      await phone();
      await ctx.shot("settings-phone");
      await wide();

      const renamed = `${original?.name} ${tag}`;

      await page.locator("#settings-name").fill(renamed);

      const saved = page.waitForResponse((r) => r.request().method() === "PUT");

      await page.getByTestId("settings-save").click();
      ctx.expect((await saved).status() === 200, "saving answers 200");
      await page.locator('aside [data-testid="clinic-name"]', { hasText: renamed }).waitFor();
      await ctx.shot("settings-renamed");

      const [stored] = await ctx.query<{ name: string }>(
        "select name from clinics where slug = 'demo'",
      );

      ctx.expect(stored?.name === renamed, "the clinics row has the new name");

      const badZone = await ctx.api("/api/clinic/settings", "PUT", {
        ...original,
        timezone: "America/New_York",
      });
      const badPhone = await ctx.api("/api/clinic/settings", "PUT", {
        ...original,
        phone: "12345",
      });

      ctx.record("badSettings", { badZone, badPhone });
      ctx.expect(badZone.status === 400 && badPhone.status === 400, "bad zone and phone: 400");

      await ctx.go("/c/demo");
      await page.getByText(renamed).first().waitFor();
      await ctx.shot("call-screen-renamed");
    });

    await ctx.step("Settings: rename the clinic back to its seeded name", async () => {
      await ctx.go("/clinic/settings");
      await page.getByTestId("settings-form").waitFor();
      await page.locator("#settings-name").fill(original?.name ?? "");

      const saved = page.waitForResponse((r) => r.request().method() === "PUT");

      await page.getByTestId("settings-save").click();
      ctx.expect((await saved).status() === 200, "saving answers 200");
      await page
        .locator('aside [data-testid="clinic-name"]', { hasText: original?.name ?? "" })
        .waitFor();
    });
  } finally {
    // Leave the run as the seed made it: other drives read the name and count the accounts.
    if (memberId) await ctx.query("delete from staff where id = $1", memberId);

    if (tempDoctor) await ctx.query("delete from doctors where id = $1", tempDoctor);

    if (goneDoctor) await ctx.query("delete from doctors where id = $1", goneDoctor);

    if (original) {
      await ctx.query(
        "update clinics set name = $1, language = $2, phone = $3, timezone = $4 where slug = 'demo'",
        original.name,
        original.language,
        original.phone,
        original.timezone,
      );
    }
  }

  await ctx.step("the name is back to the seeded one", async () => {
    const [stored] = await ctx.query<{ name: string }>(
      "select name from clinics where slug = 'demo'",
    );

    ctx.expect(stored?.name === original?.name, "the clinic has its seeded name again");
    await ctx.go("/c/demo");
    await page
      .getByText(original?.name ?? "")
      .first()
      .waitFor();
  });
}
