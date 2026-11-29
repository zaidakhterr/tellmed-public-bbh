// The clinic portal: sign in with the form, the week calendar, the demo switcher as a doctor and
// as reception, a block that opens the report, the list, a doctor's account that reaches only
// its own appointments (clinic/access.ts), sign-out, and another clinic's account.
import type { DriveContext } from "../lib/browser.ts";

const brandtId = "5eed0000-0000-4000-8000-000300000001";
const demirId = "5eed0000-0000-4000-8000-000300000003";
const brandtAccount = "5eed0000-0000-4000-8000-000700000011";
const receptionAccount = "5eed0000-0000-4000-8000-000700000001";
// A row of the Appointments list (the calendar's blocks carry data-appointment).
const listRow = 'a[href^="/clinic/appointments/"][data-doctor]:not([data-appointment])';
// Emilia Schulz's appointment with Dr. Brandt (seed day, completed intake) and its intake.
const emiliaAppointment = "5eed0000-0000-4000-8000-000900000014";
const emiliaIntake = "5eed0000-0000-4000-8000-000500000013";
// Yusuf Kaya's appointment with Dr. Demir, with an intake.
const yusufAppointment = "5eed0000-0000-4000-8000-000900000017";
const yusufIntake = "5eed0000-0000-4000-8000-000500000014";
// The marker of the turns the drive adds for a long transcript (fictional text).
const longTurn = "Filler line";

export default async function clinicPortal(ctx: DriveContext) {
  const { page } = ctx;

  await ctx.step("staff signs in with the form and lands on the calendar", async () => {
    const staff = await ctx.signInStaff();

    ctx.record("staff", staff);
    ctx.expect(staff?.role === "reception", "the form's demo login is reception");
    await page.locator('[data-testid="calendar-day"]').first().waitFor();
    await ctx.shot("calendar-phone");
  });

  // The appointments of the week on screen, read from the run's schema (Monday to Sunday in Berlin).
  const weekRows = () =>
    ctx.query<{ id: string; doctorId: string; patient: string }>(
      `select a.id::text, a.doctor_id::text as "doctorId", p.name as patient
       from appointments a join patients p on p.id = a.patient_id
       where a.starts_at >= date_trunc('week', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin'
         and a.starts_at < (date_trunc('week', now() at time zone 'Europe/Berlin') + interval '7 days')
                           at time zone 'Europe/Berlin'`,
    );
  const blocksOnScreen = () =>
    page
      .locator("[data-appointment]")
      .evaluateAll((els) =>
        els.map((el) => [el.getAttribute("data-appointment"), el.getAttribute("data-doctor")]),
      );
  // Each doctor's block fill (`var(--doctor-n-soft)`), to see it is the same in every account.
  // A doctor's colour only: where a block sits (its lane beside others) differs by account.
  const blockTones = () =>
    page.locator("[data-appointment]").evaluateAll((els) =>
      Object.fromEntries(
        els.map((el) => {
          const style = el.getAttribute("style") ?? "";
          const colour = style
            .split(";")
            .filter((rule) => /^\s*(background-color|border-color|border-style)\s*:/.test(rule));

          return [el.getAttribute("data-doctor"), colour.join(";").trim()];
        }),
      ),
    );
  let receptionTones: Record<string, string> = {};
  let brandtTones: Record<string, string> = {};

  const switchTo = async (account: string, role: string) => {
    await page.getByTestId("demo-switcher").click();

    const login = page.waitForResponse((r) => r.url().endsWith("/api/clinic/demo-login"));

    await page.locator(`[data-account="${account}"]`).click();
    ctx.expect((await login).status() === 200, "demo-login answers 200");
    await page
      .locator(`[data-testid="signed-in-account"][data-role="${role}"]`)
      .first()
      .waitFor({ state: "attached" });
  };

  await ctx.step("the Demo switcher lists the clinic's accounts", async () => {
    await page.getByTestId("demo-switcher").click();
    await page.locator(`[data-account="${brandtAccount}"]`).waitFor();

    const accounts = await ctx.api("/api/clinic/demo-accounts");

    ctx.record("demoAccounts", accounts.body);
    ctx.expect(accounts.status === 200, "the list answers 200 with DEMO_ACCOUNTS=true");
    ctx.expect(
      accounts.body?.accounts?.length === 6,
      "reception, admin and four doctors are listed",
    );
    await ctx.shot("switcher-open");
  });

  await ctx.step("as a doctor (switcher, no password) the week shows only their own", async () => {
    const login = page.waitForResponse((r) => r.url().endsWith("/api/clinic/demo-login"));

    await page.locator(`[data-account="${brandtAccount}"]`).click();
    ctx.expect((await login).status() === 200, "demo-login answers 200");
    await page
      .locator(`[data-testid="signed-in-account"][data-role="doctor"]`)
      .waitFor({ state: "attached" });

    const me = await ctx.api("/api/clinic/me");

    ctx.record("doctorMe", me.body);
    ctx.expect(me.body?.doctorId === brandtId, "/api/clinic/me is Dr. Brandt's account");

    // The switch is visible at once: a toast names the account, the account card shows it.
    await page.locator("[data-sonner-toast]", { hasText: "Dr. Miriam Brandt" }).waitFor();
    ctx.expect(
      (await page.getByTestId("signed-in-account").last().textContent())?.includes(
        "Dr. Miriam Brandt",
      ) === true,
      "the account card names Dr. Brandt",
    );

    // The whole week at desktop size, with no doctor chips: the server sends only her own.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.locator("[data-appointment]").first().waitFor();
    ctx.expect(
      (await page.locator("button[data-doctor]").count()) === 0,
      "a doctor's account has no doctor chips",
    );
    ctx.expect(
      (await page.getByRole("button", { name: "All doctors" }).count()) === 0,
      'a doctor\'s account has no "All doctors"',
    );

    const rows = await weekRows();
    const own = rows.filter((row) => row.doctorId === brandtId);
    const blocks = await blocksOnScreen();

    ctx.record("weekRows", rows);
    ctx.record("doctorBlocks", blocks);
    ctx.expect(own.length > 0, "the seed gives Dr. Brandt appointments this week");
    ctx.expect(
      blocks.length === own.length,
      `the doctor sees ${own.length} blocks, got ${blocks.length}`,
    );
    ctx.expect(
      blocks.every(([, doctor]) => doctor === brandtId),
      "every block on screen is Dr. Brandt's",
    );
    brandtTones = await blockTones();
    await ctx.shot("doctor-week");
  });

  await ctx.step("the sidebar's blocks share one left and one right edge", async () => {
    const aside = page.locator("aside");
    const edges = async (selector: string) =>
      aside
        .locator(selector)
        .first()
        .evaluate((el) => {
          const r = el.getBoundingClientRect();

          return [Math.round(r.left), Math.round(r.right)];
        });
    const clinic = await edges('[data-testid="clinic-name"] >> xpath=..');
    const nav = await edges("nav a");
    const language = await edges('[data-testid="sidebar-language"]');
    const account = await edges('[data-testid="signed-in-account"]');
    const halves = await aside
      .locator('[data-testid="sidebar-language"] button')
      .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().width)));

    ctx.record("sidebarEdges", { clinic, nav, language, account, halves });

    for (const [name, pair] of Object.entries({ clinic, language, account })) {
      ctx.expect(
        pair[0] === nav[0] && pair[1] === nav[1],
        `the ${name} block spans the navigation's edges ${nav}, got ${pair}`,
      );
    }

    ctx.expect(
      halves.length === 2 && halves[0] === halves[1],
      `EN and DE are equal halves, got ${halves}`,
    );
  });

  await ctx.step("as reception the week shows every doctor's appointments", async () => {
    await page.getByTestId("demo-switcher").click();

    const login = page.waitForResponse((r) => r.url().endsWith("/api/clinic/demo-login"));

    await page.locator(`[data-account="${receptionAccount}"]`).click();
    ctx.expect((await login).status() === 200, "demo-login answers 200");
    await page.locator(`[data-testid="signed-in-account"][data-role="reception"]`).waitFor();
    await page.locator('button[aria-pressed="true"]', { hasText: "All doctors" }).waitFor();

    const rows = await weekRows();

    await page.waitForFunction(
      (count) => document.querySelectorAll("[data-appointment]").length === count,
      rows.length,
      { timeout: 10_000 },
    );

    const blocks = await blocksOnScreen();

    ctx.record("receptionBlocks", blocks);
    ctx.expect(new Set(blocks.map(([, doctor]) => doctor)).size > 1, "more than one doctor shows");
    receptionTones = await blockTones();
    ctx.record("receptionTones", receptionTones);
    // Dr. Brandt is third in the clinic's list: her blocks keep that colour in her own account,
    // where /doctors holds only her.
    ctx.expect(
      brandtTones[brandtId]?.includes("--doctor-3-soft") === true &&
        brandtTones[brandtId] === receptionTones[brandtId],
      `Dr. Brandt's blocks have the same colour in both accounts: ${brandtTones[brandtId]}`,
    );
    await ctx.shot("reception-week");
  });

  await ctx.step("as reception the list at 1280×900 has every doctor and the chips", async () => {
    await page.getByRole("link", { name: "Appointments", exact: true }).click();
    await page.waitForURL("**/clinic/appointments");
    await page.locator(listRow).first().waitFor();
    await page.locator('button[aria-pressed="true"]', { hasText: "All doctors" }).waitFor();

    const doctors = await page
      .locator(listRow)
      .evaluateAll((els) => els.map((el) => el.getAttribute("data-doctor")));

    ctx.expect(new Set(doctors).size > 1, "the list holds more than one doctor's rows");
    await page.locator("[data-sonner-toast]").waitFor({ state: "detached", timeout: 10_000 });
    await ctx.shot("reception-list-wide");
    await page.getByRole("link", { name: "Calendar", exact: true }).click();
    await page.locator("[data-appointment]").first().waitFor();
  });

  await ctx.step("on a phone a block opens the appointment's report", async () => {
    await page.setViewportSize({ width: 390, height: 844 });

    // Emilia Schulz's appointment is seeded on the day the seed runs.
    const block = page.locator("[data-appointment]", { hasText: "Emilia Schulz" });

    await block.waitFor();
    await ctx.shot("reception-today");
    await block.click();
    await page.waitForURL("**/clinic/appointments/*");
    await page.getByRole("heading", { level: 2, name: "Emilia Schulz" }).waitFor();
    await page.getByText("Sore throat when swallowing").first().waitFor();
    await page.getByRole("region", { name: "Where it hurts" }).waitFor();
    await ctx.shot("report");
  });

  await ctx.step("the transcript tab shows the conversation", async () => {
    await page.getByRole("tab", { name: "Transcript" }).click();
    await page.getByText("About a five. Swallowing really hurts.").waitFor();
    ctx.expect(
      (await page.getByTestId("transcript-language").textContent()) === "As spoken, in English.",
      "the transcript names the language it was spoken in",
    );
    await ctx.shot("transcript");
  });

  // The seed is English; a German intake made here shows that the record stays in the language
  // it was spoken in, whatever the portal's language. Removed again: later steps count rows.
  await ctx.step("a German transcript stays German and says so", async () => {
    const [intake] = await ctx.query<{ id: string }>(
      `insert into intakes (clinic_id, patient_id, status, language, facts, report, summary,
                            specialty_id, completed_at)
       select clinic_id, id, 'completed', 'de', '{}', $1::jsonb, 'Halsschmerzen seit gestern.',
              null, now()
       from patients where id = $2
       returning id::text`,
      JSON.stringify({ main_complaint: "Halsschmerzen", patient_quotes: [] }),
      "5eed0000-0000-4000-8000-000400000014",
    );
    const intakeId = intake?.id ?? "";

    await ctx.query(
      `insert into intake_turns (intake_id, role, text) values
         ($1, 'agent', 'Hallo, was führt Sie heute zu uns?'),
         ($1, 'patient', 'Mein Hals tut seit gestern weh.')`,
      intakeId,
    );
    const [appointment] = await ctx.query<{ id: string }>(
      `insert into appointments (clinic_id, intake_id, patient_id, doctor_id, starts_at, ends_at)
       select clinic_id, id, patient_id, $2, date_trunc('day', now()) + interval '40 days 6 hours',
              date_trunc('day', now()) + interval '40 days 6 hours 20 minutes'
       from intakes where id = $1
       returning id::text`,
      intakeId,
      brandtId,
    );

    try {
      await ctx.go(`/clinic/appointments/${appointment?.id}`);
      await page.getByRole("tab", { name: "Transcript" }).click();
      await page.getByText("Mein Hals tut seit gestern weh.").waitFor();
      ctx.expect(
        (await page.getByTestId("transcript-language").textContent()) === "As spoken, in German.",
        "a German transcript in the English portal says it is German",
      );
      await ctx.shot("transcript-german");
    } finally {
      await ctx.query("delete from appointments where intake_id = $1", intakeId);
      await ctx.query("delete from intakes where id = $1", intakeId);
    }
  });

  await ctx.step(
    "a long transcript scrolls inside its box; on a wide screen the page fits the window",
    async () => {
      // 60 more turns for Emilia's intake, in this run's schema only; taken out again below.
      await ctx.query(
        `delete from intake_turns where intake_id = $1 and text like $2`,
        emiliaIntake,
        `${longTurn}%`,
      );

      for (let index = 1; index <= 60; index += 1) {
        await ctx.query(
          `insert into intake_turns (intake_id, role, text) values ($1, $2, $3)`,
          emiliaIntake,
          index % 2 === 1 ? "agent" : "patient",
          `${longTurn} ${index}: Does swallowing get worse in the evening, or does it stay the same all day?`,
        );
      }

      const box = page.getByTestId("transcript-scroll");
      const lastLine = box.locator("li", { hasText: `${longTurn} 60:` });
      const measure = () =>
        page.evaluate(() => {
          const element = document.querySelector<HTMLElement>('[data-testid="transcript-scroll"]');
          const language = document.querySelector('[data-testid="transcript-language"]');
          const body = document.querySelector('[data-testid="body-column"]');

          return {
            page: document.documentElement.scrollHeight,
            window: window.innerHeight,
            scrollY: window.scrollY,
            scrollHeight: element?.scrollHeight ?? 0,
            clientHeight: element?.clientHeight ?? 0,
            scrollTop: element?.scrollTop ?? -1,
            tabIndex: element?.tabIndex ?? -2,
            label: element?.getAttribute("aria-label") ?? "",
            moreAbove: element?.hasAttribute("data-more-above") ?? false,
            moreBelow: element?.hasAttribute("data-more-below") ?? false,
            boxTop: element?.getBoundingClientRect().top ?? 0,
            languageBottom: language?.getBoundingClientRect().bottom ?? Number.POSITIVE_INFINITY,
            bodyBottom: body?.getBoundingClientRect().bottom ?? Number.POSITIVE_INFINITY,
            bodyScrolls: (body?.scrollHeight ?? 0) > (body?.clientHeight ?? 0),
            bodyMoreBelow: body?.hasAttribute("data-more-below") ?? false,
          };
        });

      await page.setViewportSize({ width: 1280, height: 800 });
      await ctx.go(`/clinic/appointments/${emiliaAppointment}`);
      await page.getByRole("tab", { name: "Transcript" }).click();
      await lastLine.waitFor({ state: "attached" });

      const wide = await measure();

      ctx.record("transcriptWide", wide);
      ctx.expect(
        wide.page === wide.window,
        `the page is as tall as the window: ${wide.page} vs ${wide.window}`,
      );
      ctx.expect(wide.scrollHeight > wide.clientHeight, "the transcript scrolls inside its box");
      ctx.expect(
        wide.scrollTop === 0 && !wide.moreAbove && wide.moreBelow,
        "it opens at the top, faded below",
      );
      ctx.expect(
        wide.tabIndex === 0 && wide.label === "Conversation",
        "the box is a labelled Tab stop",
      );
      ctx.expect(
        wide.languageBottom <= wide.boxTop,
        "the language line stays above the scrolling text",
      );
      ctx.expect(wide.bodyBottom <= wide.window, "the body column ends inside the window");
      ctx.expect(
        wide.bodyScrolls === wide.bodyMoreBelow,
        "the body column is faded below exactly when it has more",
      );
      await page.locator("[data-sonner-toast]").waitFor({ state: "detached", timeout: 10_000 });
      await ctx.shot("transcript-wide");

      // To the end of the box, then a frame for its scroll event to mark the edges.
      await box.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(true))));

      const scrolled = await measure();
      const line = await lastLine.boundingBox();

      ctx.record("transcriptWideScrolled", scrolled);
      ctx.expect(
        line !== null &&
          line.y >= scrolled.boxTop &&
          line.y + line.height <= scrolled.boxTop + scrolled.clientHeight + 1,
        "the last line scrolls into view inside the box",
      );
      // Turns come in the order they were said, also past a turn id with more digits.
      ctx.expect(
        (await box.locator("li").last().textContent())?.includes(`${longTurn} 60:`) === true,
        "the last turn added is the last line",
      );
      ctx.expect(
        scrolled.scrollY === 0 && scrolled.page === scrolled.window,
        "the page itself did not scroll",
      );
      ctx.expect(scrolled.moreAbove && !scrolled.moreBelow, "at the end it is faded above only");

      // Another tab and back: the conversation opens at its top again.
      await page.getByRole("tab", { name: "Report" }).click();
      await page.getByTestId("report-scroll").waitFor();

      const report = await measure();

      ctx.expect(report.page === report.window, "with the Report tab the page fits the window too");
      await page.getByRole("tab", { name: "Transcript" }).click();
      await lastLine.waitFor({ state: "attached" });
      ctx.expect((await measure()).scrollTop === 0, "the transcript opens at its top again");

      await page.setViewportSize({ width: 390, height: 844 });
      await box.scrollIntoViewIfNeeded();

      const phone = await measure();

      ctx.record("transcriptPhone", phone);
      ctx.expect(phone.page > phone.window, "on a phone the page scrolls");
      ctx.expect(
        phone.clientHeight <= Math.ceil(phone.window * 0.7) &&
          phone.scrollHeight > phone.clientHeight,
        `on a phone the transcript is capped (${phone.clientHeight} px) and scrolls inside`,
      );
      await ctx.shot("transcript-phone");
    },
  );

  await ctx.step("the calendar and the list still scroll as a page", async () => {
    // A short wide window, so both are taller than it.
    await page.setViewportSize({ width: 1280, height: 500 });

    for (const [name, url, rows] of [
      ["Calendar", "**/clinic", "[data-appointment]"],
      ["Appointments", "**/clinic/appointments", listRow],
    ] as const) {
      await page.getByRole("link", { name, exact: true }).click();
      await page.waitForURL(url);
      // The screen's own rows: the last screen stays until the next one's script is there.
      await page.locator(rows).first().waitFor();
      ctx.expect(
        (await page.locator("[data-clinic-fill]").count()) === 0,
        `${name} is no filling page`,
      );

      const scroll = await page.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);

        return {
          page: document.documentElement.scrollHeight,
          window: window.innerHeight,
          scrollY: window.scrollY,
        };
      });

      ctx.record(`scroll${name}`, scroll);
      ctx.expect(scroll.page > scroll.window && scroll.scrollY > 0, `${name} scrolls as a page`);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await ctx.query(
      `delete from intake_turns where intake_id = $1 and text like $2`,
      emiliaIntake,
      `${longTurn}%`,
    );
  });

  await ctx.step("the Appointments list (through the menu) has the seeded patients", async () => {
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("link", { name: "Appointments", exact: true }).click();
    await page.waitForURL("**/clinic/appointments");
    await page.locator('a[href^="/clinic/appointments/"]', { hasText: "Lena Fischer" }).waitFor();
    await page.locator('a[href^="/clinic/appointments/"]', { hasText: "Tobias Wagner" }).waitFor();

    const list = await ctx.api("/api/clinic/appointments");

    ctx.record("appointmentsApi", list.body);
    await ctx.shot("appointments");
  });

  await ctx.step("as Dr. Demir the calendar and the list hold only her own", async () => {
    await switchTo(await demirAccount(ctx), "doctor");

    const me = await ctx.api("/api/clinic/me");

    ctx.expect(me.body?.doctorId === demirId, "/api/clinic/me is Dr. Demir's account");

    // On a phone: the calendar (today's day) and the list, no chips on either.
    await page.locator('[data-testid="calendar-day"]').first().waitFor();
    ctx.expect(
      (await page.locator("button[data-doctor]").count()) === 0,
      "no doctor chips on a doctor's calendar",
    );
    // Today may be a day she doesn't work: pick the first day of the week with one of hers.
    const [day] = await ctx.query<{ day: string }>(
      `select to_char(min(starts_at) at time zone 'Europe/Berlin', 'YYYY-MM-DD') as day
       from appointments
       where doctor_id = $1
         and starts_at >= date_trunc('week', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin'
         and starts_at < (date_trunc('week', now() at time zone 'Europe/Berlin') + interval '7 days')
                         at time zone 'Europe/Berlin'`,
      demirId,
    );

    if (day?.day) {
      await page.locator(`button[data-day="${day.day}"]`).click();
      await page.locator(`[data-appointment][data-doctor="${demirId}"]`).first().waitFor();
    }

    await page.locator("[data-sonner-toast]").waitFor({ state: "detached", timeout: 10_000 });
    await ctx.shot("demir-calendar-phone");
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("link", { name: "Appointments", exact: true }).click();
    await page.waitForURL("**/clinic/appointments");
    await page.locator(listRow).first().waitFor();

    const own = await ctx.query<{ id: string }>(
      `select a.id::text from appointments a join clinics c on c.id = a.clinic_id
       where a.doctor_id = $1
         and a.starts_at >= date_trunc('day', now() at time zone c.timezone) at time zone c.timezone`,
      demirId,
    );
    const rows = await page
      .locator(listRow)
      .evaluateAll((els) => els.map((el) => el.getAttribute("data-doctor")));

    ctx.record("demirListRows", rows);
    ctx.expect(rows.length === own.length, `${own.length} rows of hers, got ${rows.length}`);
    ctx.expect(
      rows.every((doctor) => doctor === demirId),
      "every row is Dr. Demir's",
    );
    ctx.expect(
      (await page.locator("button[data-doctor]").count()) === 0,
      "no doctor chips on a doctor's list",
    );
    await ctx.shot("demir-list-phone");

    // At 1280×900: the list, then the whole week.
    await page.setViewportSize({ width: 1280, height: 900 });
    await ctx.shot("demir-list-wide");
    await page.getByRole("link", { name: "Calendar", exact: true }).click();
    await page.locator('[data-testid="calendar-day"]').first().waitFor();

    const week = (await weekRows()).filter((row) => row.doctorId === demirId);

    await page.waitForFunction(
      (count) => document.querySelectorAll("[data-appointment]").length === count,
      week.length,
      { timeout: 10_000 },
    );

    const blocks = await blocksOnScreen();
    const tones = await blockTones();

    ctx.record("demirBlocks", blocks);
    ctx.record("demirTones", tones);
    ctx.expect(week.length > 0, "the seed gives Dr. Demir an appointment this week");
    ctx.expect(
      blocks.every(([, doctor]) => doctor === demirId),
      "every block on screen is Dr. Demir's",
    );
    ctx.expect(
      tones[demirId] !== undefined && tones[demirId] === receptionTones[demirId],
      `her blocks keep the colour reception sees: ${tones[demirId]} / ${receptionTones[demirId]}`,
    );
    await ctx.shot("demir-week");
  });

  await ctx.step("Dr. Demir's API answers hold only her own", async () => {
    const doctors = await ctx.api("/api/clinic/doctors");
    const from = await weekStart(ctx);
    const calendar = await ctx.api(`/api/clinic/calendar?from=${from}&days=7`);
    const list = await ctx.api("/api/clinic/appointments");

    ctx.record("demirApi", { doctors: doctors.body, calendar: calendar.body, list: list.body });
    ctx.expect(
      doctors.body?.doctors?.length === 1 && doctors.body.doctors[0].id === demirId,
      "/doctors holds only Dr. Demir",
    );
    ctx.expect(
      calendar.body?.appointments?.length > 0 &&
        calendar.body.appointments.every((a: { doctorId: string }) => a.doctorId === demirId),
      "/calendar holds only her appointments",
    );
    // Her own hours: weekdays only (Dr. Brandt's weekend hours are not hers).
    ctx.expect(
      calendar.body?.hours?.every((h: { weekday: number }) => h.weekday <= 5) === true,
      `/calendar's hours are hers (weekdays): ${JSON.stringify(calendar.body?.hours)}`,
    );
    ctx.expect(
      list.body?.appointments?.length > 0 &&
        list.body.appointments.every((a: { doctorId: string }) => a.doctorId === demirId),
      "/appointments holds only her appointments",
    );
  });

  await ctx.step("Dr. Demir gets 404 for another doctor's appointment and marks", async () => {
    // Make Emilia's report look stuck (completed over a minute ago, none written), so an open
    // that got past the access check would start the report job again; put it back afterwards.
    const [saved] = await ctx.query<{ report: string; started: string | null }>(
      `select report::text, report_started_at::text as started from intakes where id = $1`,
      emiliaIntake,
    );

    await ctx.query(
      `update intakes set report = null, report_started_at = null,
              completed_at = least(completed_at, now() - interval '5 minutes') where id = $1`,
      emiliaIntake,
    );

    // The requests run first and the report is put back in `finally`, so a failed check never
    // leaves it null for the next reception open.
    const probe = async () => {
      const other = await ctx.api(`/api/clinic/appointments/${emiliaAppointment}`);
      const otherPins = await ctx.api(`/api/pins/${emiliaIntake}`);
      const otherPut = await ctx.api(`/api/pins/${emiliaIntake}`, "PUT", { pins: [] });
      // An intake with no appointment yet is no doctor's to read.
      const unbooked = await ctx.api(`/api/pins/${ctx.run.openIntakeId}`);
      // Controls: her own appointment and marks answer 200; her PUT stays 403.
      const own = await ctx.api(`/api/clinic/appointments/${yusufAppointment}`);
      const ownPins = await ctx.api(`/api/pins/${yusufIntake}`);
      const ownPut = await ctx.api(`/api/pins/${yusufIntake}`, "PUT", { pins: [] });

      const [after] = await ctx.query<{ started: string | null }>(
        `select report_started_at::text as started from intakes where id = $1`,
        emiliaIntake,
      );

      return { other, otherPins, otherPut, unbooked, own, ownPins, ownPut, after };
    };
    let answers: Awaited<ReturnType<typeof probe>>;

    try {
      answers = await probe();
    } finally {
      await ctx.query(
        `update intakes set report = $2::text::jsonb, report_started_at = $3::text::timestamptz where id = $1`,
        emiliaIntake,
        saved?.report ?? null,
        saved?.started ?? null,
      );
    }

    const { other, otherPins, otherPut, unbooked, own, ownPins, ownPut, after } = answers;

    ctx.record("demirRefusals", {
      other: other.status,
      otherBody: other.body,
      otherPins: otherPins.status,
      otherPut: otherPut.status,
      unbooked: unbooked.status,
      own: own.status,
      ownPins: ownPins.status,
      ownPut: ownPut.status,
    });
    ctx.expect(other.status === 404, `another doctor's appointment is 404, got ${other.status}`);
    ctx.expect(
      other.body?.error === "appointment not found",
      "the same 404 as another clinic's appointment",
    );
    ctx.expect(otherPins.status === 404, `its marks are 404, got ${otherPins.status}`);
    ctx.expect(otherPut.status === 404, `writing its marks is 404, got ${otherPut.status}`);
    ctx.expect(
      unbooked.status === 404,
      `an unbooked intake's marks are 404, got ${unbooked.status}`,
    );
    ctx.expect(own.status === 200, `her own appointment is 200, got ${own.status}`);
    ctx.expect(own.body?.appointment?.report != null, "her own appointment carries its report");
    ctx.expect(ownPins.status === 200, `her own intake's marks are 200, got ${ownPins.status}`);
    ctx.expect(ownPut.status === 403, `staff still can't change marks, got ${ownPut.status}`);
    ctx.expect(after?.started === null, "the refused open started no report job");

    // By address: the "not found" state, not a broken page.
    await page.setViewportSize({ width: 390, height: 844 });
    await ctx.go(`/clinic/appointments/${emiliaAppointment}`);
    await page.getByTestId("appointment-not-found").waitFor();
    ctx.expect(
      (await page.getByRole("heading", { level: 2, name: "Emilia Schulz" }).count()) === 0,
      "no patient name shows",
    );
    await ctx.shot("demir-not-found");
  });

  await ctx.step("reception reads the same appointment and marks (control)", async () => {
    await switchTo(receptionAccount, "reception");

    const one = await ctx.api(`/api/clinic/appointments/${emiliaAppointment}`);
    const marks = await ctx.api(`/api/pins/${emiliaIntake}`);
    // A fresh intake with no appointment (earlier drives may have booked the seeded open one).
    const [fresh] = await ctx.query<{ id: string }>(
      `insert into intakes (clinic_id, patient_id, language) select clinic_id, patient_id, 'en'
         from intakes where id = $1 returning id::text`,
      ctx.run.openIntakeId,
    );
    const unbooked = await ctx.api(`/api/pins/${fresh?.id}`);

    await ctx.query("delete from intakes where id = $1", fresh?.id);
    ctx.expect(one.status === 200, `reception opens it, got ${one.status}`);
    ctx.expect(one.body?.appointment?.report != null, "with its report");
    ctx.expect(marks.status === 200, `reception reads its marks, got ${marks.status}`);
    // An intake with no appointment is nobody's on the staff side, reception included.
    ctx.expect(
      unbooked.status === 404,
      `but not an unbooked intake's (404), got ${unbooked.status}`,
    );
  });

  await ctx.step("sign out", async () => {
    await ctx.signOutStaff();
    ctx.expect((await ctx.api("/api/clinic/me")).status === 401, "signed out");
  });

  await ctx.step("another clinic's staff gets 404 for this clinic's appointment", async () => {
    const { hashPassword } = await import("../../../../apps/server/src/session.ts");
    const tag = Date.now().toString(36);
    const email = `staff-${tag}@other.tellmed.example`;
    const [clinic] = await ctx.query<{ id: string }>(
      `insert into clinics (slug, name) values ($1, 'Other test clinic') returning id::text`,
      `other-${tag}`,
    );
    const [other] = await ctx.query<{ id: string }>(
      `insert into staff (clinic_id, email, password_hash, name) values ($1, $2, $3, 'Other staff')
       returning id::text`,
      clinic?.id ?? "",
      email,
      await hashPassword("other-password"),
    );
    const [demoAppointment] = await ctx.query<{ id: string }>(
      `select a.id::text from appointments a join clinics c on c.id = a.clinic_id
       where c.slug = 'demo' limit 1`,
    );
    const login = await ctx.api("/api/clinic/login", "POST", { email, password: "other-password" });
    const one = await ctx.api(`/api/clinic/appointments/${demoAppointment?.id}`);
    const list = await ctx.api("/api/clinic/appointments");
    const demoLogin = await ctx.api("/api/clinic/demo-login", "POST", { id: other?.id });

    ctx.record("otherClinic", {
      login: login.status,
      one: one.status,
      list: list.body,
      demoLogin: demoLogin.status,
    });
    ctx.expect(login.status === 200, "the other clinic's staff signs in");
    ctx.expect(one.status === 404, `this clinic's appointment answers 404, got ${one.status}`);
    ctx.expect(list.body?.appointments?.length === 0, "their list is empty");
    ctx.expect(
      demoLogin.status === 404,
      "the switcher never signs in an account of another clinic",
    );
  });
}

async function demirAccount(ctx: DriveContext): Promise<string> {
  const [row] = await ctx.query<{ id: string }>(
    `select id::text from staff where email = 'demir@demo.tellmed.example'`,
  );

  return row?.id ?? "";
}

/** Monday of this week in the clinic's zone, `YYYY-MM-DD`. */
async function weekStart(ctx: DriveContext): Promise<string> {
  const [row] = await ctx.query<{ day: string }>(
    `select to_char(date_trunc('week', now() at time zone 'Europe/Berlin'), 'YYYY-MM-DD') as day`,
  );

  return row?.day ?? "";
}
