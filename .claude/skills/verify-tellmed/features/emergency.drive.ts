// The emergency path: words from the server's phrase list ("can't breathe") replace the
// conversation with the fixed 112 page, in both languages, and the intake offers no times.
import type { DriveContext } from "../lib/browser.ts";
import { copy, lang, startAsNewPatient } from "../lib/patient.ts";

// Each holds a phrase from apps/server/src/intake/phrases.ts, so the model's own check is not needed.
const words = {
  en: "I have a crushing pain in my chest and I can't breathe.",
  de: "Ich habe starke Schmerzen in der Brust und kann nicht atmen.",
};

const title = { en: "Please call 112 now", de: "Bitte rufen Sie jetzt die 112 an" };

type IntakeRow = { status: string; appointments: number; lastRole: string; lastText: string };

export default async function emergency(ctx: DriveContext) {
  const { page } = ctx;
  const language = lang(ctx);
  const other = language === "de" ? "en" : "de";
  const t = copy[language];
  const screen = page.locator('[data-testid="emergency"]');

  const { intakeId } = await ctx.step("a new patient starts an intake", async () =>
    startAsNewPatient(ctx),
  );

  await ctx.step("emergency words replace the conversation with the 112 page", async () => {
    await page.locator('[data-testid="turns"] [data-role="agent"]').first().waitFor({
      timeout: 20_000,
    });
    await page.getByRole("textbox", { name: t.answer }).fill(words[language]);
    await page.getByRole("button", { name: t.submit }).click();
    await screen.waitFor({ timeout: 40_000 });

    ctx.expect(
      (await screen.locator(`section[lang="${language}"] h1`).textContent()) === title[language],
      "the page is in the patient's language first",
    );
    ctx.expect(
      (await screen.locator(`section[lang="${other}"] h2`).textContent()) === title[other],
      "the other language is below it",
    );
    ctx.expect((await screen.locator('a[href="tel:112"]').count()) === 1, "one button calls 112");
    ctx.expect((await page.getByRole("textbox").count()) === 0, "nothing more to type");
    ctx.expect((await page.locator('[data-testid="turns"]').count()) === 0, "no conversation");
    await ctx.shot("emergency");
  });

  await ctx.step("the intake is an emergency: no times, no appointment", async () => {
    const [row] = await ctx.query<IntakeRow>(
      `select i.status,
              (select count(*)::int from appointments a where a.intake_id = i.id) as appointments,
              (select role from intake_turns t where t.intake_id = i.id order by t.id desc limit 1) as "lastRole",
              (select text from intake_turns t where t.intake_id = i.id order by t.id desc limit 1) as "lastText"
         from intakes i where i.id = $1`,
      intakeId,
    );
    const slots = await ctx.api(`/api/booking/slots?intake=${intakeId}`);

    ctx.record("intake", row);
    ctx.record("slotsStatus", slots.status);
    ctx.expect(row?.status === "emergency", "the intake's status is emergency");
    ctx.expect(row?.appointments === 0, "no appointment was made");
    ctx.expect(
      row?.lastRole === "agent" && /112/.test(row.lastText),
      "the last line is the 112 one",
    );
    ctx.expect(slots.status === 409, "the booking API offers no times for it");
  });

  await ctx.step("a reload still shows the 112 page", async () => {
    await page.reload();
    await screen.waitFor({ timeout: 15_000 });
    ctx.expect((await page.getByRole("textbox").count()) === 0, "still nothing to type");
    await ctx.shot("emergency-after-reload");
  });
}
