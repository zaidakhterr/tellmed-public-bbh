// Voice turn-taking, the server's half: a spoken part sent with `continues: true` joins the
// patient's last turn and takes back the reply to it. No live voice session: the drive types the
// first part and sends the rest the way the intake screen does when the patient kept talking.
import type { DriveContext } from "../lib/browser.ts";
import { lang, startAsNewPatient, typeTurn } from "../lib/patient.ts";

const parts = {
  en: ["It hurts when I turn my head,", "mostly to the left side and in the morning."],
  de: ["Es tut weh, wenn ich den Kopf drehe,", "vor allem nach links und am Morgen."],
};

type Row = { id: string; role: string; text: string };

export default async function voiceTurns(ctx: DriveContext) {
  const { page } = ctx;
  const language = lang(ctx);
  const [first, rest] = parts[language];
  const whole = `${first} ${rest}`;

  const { intakeId } = await ctx.step("a new patient starts an intake", async () =>
    startAsNewPatient(ctx),
  );

  const rows = () =>
    ctx.query<Row>(
      "select id::text as id, role, text from intake_turns where intake_id = $1 order by id",
      intakeId,
    );

  const before = await ctx.step("the first part is sent and answered", async () => {
    await page.locator('[data-testid="turns"] [data-role]').first().waitFor({ timeout: 20_000 });
    await typeTurn(ctx, first);

    const found = await rows();

    ctx.record("rowsBefore", found);
    ctx.expect(found.at(-1)?.role === "agent", "the first part has its reply");

    return found;
  });

  await ctx.step("the rest arrives with continues: true", async () => {
    const answer = await ctx.api(`/api/intake/${intakeId}/turn`, "POST", {
      text: rest,
      language,
      continues: true,
    });

    ctx.record("continueAnswer", answer.body);
    ctx.expect(answer.status === 200 && Boolean(answer.body?.say), "the rest gets a reply");

    const after = await rows();
    const patient = after.filter((row) => row.role === "patient");

    ctx.record("rowsAfter", after);
    ctx.expect(patient.length === 1, "still one patient turn");
    ctx.expect(patient[0]?.text === whole, "the patient turn holds both parts");
    ctx.expect(
      !after.some((row) => row.id === before.at(-1)?.id),
      "the reply to the first part is gone",
    );
    ctx.expect(after.at(-1)?.role === "agent", "the new reply is the last row");
  });

  await ctx.step("a reload shows one joined turn", async () => {
    const bubbles = page.locator('[data-testid="turns"] [data-role="patient"]');

    await page.reload();
    await bubbles.first().waitFor({ timeout: 15_000 });
    ctx.expect((await bubbles.count()) === 1, "one patient bubble");
    ctx.expect((await bubbles.first().textContent()) === whole, "it shows both parts");
    await ctx.shot("joined");
  });
}
