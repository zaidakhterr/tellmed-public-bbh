// Conversation: typed turns on the intake screen, and a reload at each stage shows the right
// thing (mid-conversation, body picture asked, times offered, booked). Also: closing the body
// picture without a pin asks once more; after the offer the patient asks for afternoon times and
// gets them; the card's chips and "More times"; a failed booking shows the retry view; a booking
// whose browser finish call is lost still completes the intake and writes the report once.
import type { DriveContext } from "../lib/browser.ts";
import {
  afternoonLine,
  afternoonWish,
  answerTo,
  closeSheetWithoutPin,
  copy,
  lang,
  pinKneeAndDone,
  slotHours,
  slotsChanged,
  startAsNewPatient,
  topicAnswers,
  topicOf,
  typeTurn,
} from "../lib/patient.ts";

export default async function intake(ctx: DriveContext) {
  const { page } = ctx;
  const language = lang(ctx);
  const t = copy[language];
  const bubbles = page.locator('[data-testid="turns"] [data-role]');
  const agent = page.locator('[data-testid="turns"] [data-role="agent"]');

  const { intakeId } = await ctx.step("a new patient starts an intake", async () =>
    startAsNewPatient(ctx),
  );
  const card = page.locator(`[data-intake="${intakeId}"]:not(section)`);
  const sheet = page.locator(`section[data-intake="${intakeId}"]`);
  const bodyOpen = page.getByRole("button", { name: t.bodyOpen });
  let last = "";

  async function reload() {
    const before = await bubbles.count();

    await page.reload();
    await bubbles.nth(before - 1).waitFor({ timeout: 15_000 });
    ctx.expect((await bubbles.count()) === before, `all ${before} turns are back after a reload`);
  }

  async function facts() {
    const rows = await ctx.query<{ facts: Record<string, string | string[] | undefined> }>(
      "select facts from intakes where id = $1",
      intakeId,
    );

    return rows[0]?.facts ?? {};
  }

  await ctx.step("first answer, then a reload mid-conversation", async () => {
    await bubbles.first().waitFor({ timeout: 20_000 });
    last = await typeTurn(ctx, topicAnswers[language].complaint[0] ?? "");
    await reload();
    await ctx.shot("reload-mid");
  });

  await ctx.step(
    "answer until the body picture is asked; reload; it can be opened again",
    async () => {
      const asked = async () => (await sheet.count()) > 0 || (await bodyOpen.count()) > 0;

      for (let turn = 0; turn < 6 && !(await asked()); turn++) {
        last = await typeTurn(ctx, answerTo(last, language, 0));
      }
      ctx.expect(await asked(), "the agent asked for the body picture");
      await reload();
      ctx.expect((await sheet.count()) === 0, "the sheet is closed after the reload");
      await bodyOpen.click();
      await ctx.shot("reload-body-asked");
    },
  );

  await ctx.step(
    "close it with × and no pin: asked once more, the button stays, no times",
    async () => {
      last = await closeSheetWithoutPin(ctx, intakeId);
      ctx.record("afterClose", last);
      ctx.expect(
        /show on body|am körper zeigen/i.test(last),
        "the agent asks once more for the body picture",
      );
      ctx.expect((await bodyOpen.count()) > 0, "the Show on body button stays");
      ctx.expect((await card.count()) === 0, "no times after a close without a pin");
      ctx.expect((await facts()).body_map === "reasked", "body_map is reasked");
      await ctx.shot("body-closed-no-pin");
    },
  );

  await ctx.step("open it again, pin, Done: the question is answered", async () => {
    await bodyOpen.click();
    last = await pinKneeAndDone(ctx, intakeId);
    ctx.expect((await facts()).body_map === "marked", "Done after the re-ask marks it");
  });

  // Agent lines from here on are the offer and after it.
  let offerAt = 0;

  await ctx.step(
    "answer until the times are offered; reload; the card is still there",
    async () => {
      for (let turn = 0; turn < 12 && (await card.count()) === 0; turn++) {
        last = await typeTurn(ctx, answerTo(last, language, 0));
      }
      ctx.expect((await card.count()) > 0, "the times were offered");
      offerAt = (await agent.count()) - 1;

      const asked = (await facts()).asked ?? [];

      ctx.record("askedBeforeOffer", asked);
      ctx.expect(
        asked.includes("medications") && asked.includes("allergies"),
        "medicines and allergies were asked before the times",
      );
      await reload();
      await card.locator("[data-starts-at]").first().waitFor({ timeout: 15_000 });
      await ctx.shot("reload-offered");
    },
  );

  await ctx.step("ask for afternoon times: the card shows only times after 2 p.m.", async () => {
    const before = (await slotHours(ctx, intakeId)).map((slot) => slot.iso);
    const line = await typeTurn(ctx, afternoonWish[language]);
    const after = await slotsChanged(ctx, intakeId, before);

    ctx.record("afternoonLine", line);
    ctx.record("afternoonSlots", after);
    ctx.expect(
      line.includes(afternoonLine[language]),
      `the agent says "${afternoonLine[language]}"`,
    );
    ctx.expect(topicOf(line) === undefined, "no intake question after the offer");
    ctx.expect(
      after.length > 0 && after.every((slot) => slot.hour >= 14),
      "every slot is from 2 p.m.",
    );
    await ctx.shot("afternoon-slots");
  });

  await ctx.step("the card's own controls: Morning, then More times", async () => {
    const chips = page.locator('[data-testid="slot-chips"] button');
    const before = (await slotHours(ctx, intakeId)).map((slot) => slot.iso);

    await chips.first().click();

    const morning = await slotsChanged(ctx, intakeId, before);

    ctx.expect(
      morning.every((slot) => slot.hour < 12),
      "Morning shows only morning slots",
    );
    await ctx.shot("chip-morning");

    const lastMorning = morning.at(-1)?.iso ?? "";

    await page.locator('[data-testid="more-times"]').click();

    const more = await slotsChanged(
      ctx,
      intakeId,
      morning.map((slot) => slot.iso),
    );

    ctx.record("moreSlots", more);
    ctx.expect(
      more.every((slot) => slot.iso > lastMorning && slot.hour < 12),
      "More times are later mornings",
    );
    await ctx.shot("chip-more");
  });

  await ctx.step(
    "a booking that fails in transit shows the retry view, and retry works",
    async () => {
      await page.route("**/api/booking/book", (route) => route.abort());
      await card.locator("[data-starts-at]").first().click();
      await card
        .getByRole("button", { name: language === "de" ? "Erneut versuchen" : "Try again" })
        .waitFor({
          timeout: 10_000,
        });
      await ctx.shot("book-failed");
      await page.unroute("**/api/booking/book");
      await card
        .getByRole("button", { name: language === "de" ? "Erneut versuchen" : "Try again" })
        .click();
      await card.locator("[data-starts-at]").first().waitFor({ timeout: 15_000 });
    },
  );

  await ctx.step(
    "book with the browser's finish call lost: the intake still completes, one report",
    async () => {
      await page.route("**/api/intake/*/finish", (route) => route.abort());
      await card.locator("[data-starts-at]").first().click();
      await page.locator(`[data-intake="${intakeId}"][data-booked]`).waitFor({ timeout: 15_000 });

      // At once, while the report is still being written: three more finishes start no second job
      // (the booking's claim time stays the same).
      const claimed = await ctx.query<{ started: string | null; pending: boolean }>(
        "select report_started_at::text as started, report is null as pending from intakes where id = $1",
        intakeId,
      );

      await page.unroute("**/api/intake/*/finish");
      await Promise.all([1, 2, 3].map(() => ctx.api(`/api/intake/${intakeId}/finish`, "POST", {})));

      const reclaimed = await ctx.query<{ started: string | null }>(
        "select report_started_at::text as started from intakes where id = $1",
        intakeId,
      );

      ctx.record("claim", { claimed: claimed[0], reclaimed: reclaimed[0] });
      ctx.expect(Boolean(claimed[0]?.started), "the booking claimed the report job");
      ctx.expect(claimed[0]?.pending === true, "the report was still being written");
      ctx.expect(
        reclaimed[0]?.started === claimed[0]?.started,
        "finishes during the report started no second job",
      );

      const after = await agent.count();
      const scheduling = (await agent.allTextContents()).slice(offerAt, after);

      ctx.expect(
        scheduling.every((line) => topicOf(line) === undefined),
        "no intake question after the offer",
      );

      let row: { status: string; summary: string | null; started: string | null } | undefined;

      for (let tries = 0; tries < 60; tries++) {
        row = (
          await ctx.query<{ status: string; summary: string | null; started: string | null }>(
            "select status, summary, report_started_at::text as started from intakes where id = $1",
            intakeId,
          )
        )[0];

        if (row?.summary) break;
        await page.waitForTimeout(1000);
      }

      ctx.record("afterLostFinish", row);
      ctx.expect(row?.status === "completed", "the booking completed the intake");
      ctx.expect(Boolean(row?.summary), "the report was written without the browser's finish");

      ctx.expect(row?.started === claimed[0]?.started, "the report came from the one claimed job");
    },
  );

  await ctx.step(
    "reload a booked intake: time, doctor and the clinic's name, no input",
    async () => {
      await page.reload();

      const booked = page.locator(`[data-intake="${intakeId}"][data-booked]`);

      await booked.waitFor({ timeout: 15_000 });
      await page.getByText(t.finished).waitFor({ timeout: 15_000 });

      const text = (await booked.textContent()) ?? "";

      ctx.record("bookedAfterReload", text);
      ctx.expect(text.includes("Praxis am Lindenpark"), "the clinic's name is shown");
      ctx.expect(/Dr\. /.test(text), "the doctor is shown");
      ctx.expect(
        (await page.getByRole("textbox", { name: t.answer }).count()) === 0,
        "no input on a finished intake",
      );
      await ctx.shot("reload-booked");
    },
  );
}
