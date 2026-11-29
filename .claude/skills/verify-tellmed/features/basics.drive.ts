// Patient basics: a new patient is asked full name, date of birth, and height and weight, after
// the medical questions and before the times, and the answers land on the patient row. The same
// patient's next intake asks none of them and still reaches the times.
import type { DriveContext } from "../lib/browser.ts";
import {
  basicTopics,
  converse,
  expectedBasics,
  lang,
  patientBasics,
  repeatedTopics,
  startAsNewPatient,
  topicOf,
} from "../lib/patient.ts";

const basicKeys: readonly string[] = basicTopics;

export default async function basics(ctx: DriveContext) {
  const language = lang(ctx);
  const { page } = ctx;

  const { intakeId } = await ctx.step("a new patient starts an intake", async () =>
    startAsNewPatient(ctx),
  );

  await ctx.step("first intake: the basics are asked after the medical questions", async () => {
    const { said } = await converse(ctx, intakeId);
    const topics = said.map((line) => topicOf(line) ?? "-");
    const row = await patientBasics(ctx, intakeId);

    ctx.record("first", { intakeId, said, topics, row });
    await ctx.shot("first-offered");
    ctx.expect(
      (await page.locator(`[data-intake="${intakeId}"]:not(section)`).count()) > 0,
      "the times were offered",
    );
    ctx.expect(repeatedTopics(said).length === 0, "no question twice");
    ctx.expect(
      basicTopics.every((topic) => topics.indexOf(topic) > topics.indexOf("allergies")),
      `name, date of birth, height and weight after the medical questions (${topics.join(", ")})`,
    );
    ctx.expect(
      row?.name === expectedBasics.name &&
        row.dateOfBirth === expectedBasics.dateOfBirth &&
        row.heightCm === expectedBasics.heightCm &&
        row.weightKg === expectedBasics.weightKg,
      `the patient row holds the basics (${JSON.stringify(row)})`,
    );
  });

  const second = await ctx.step("the intake is finished; a second one starts", async () => {
    const finished = await ctx.api(`/api/intake/${intakeId}/finish`, "POST");

    ctx.expect(finished.status === 200, "the first intake is finished");

    const started = await ctx.api("/api/patient/intake", "POST", { language });
    const id = String(started.body?.intakeId ?? started.body?.id ?? "");

    ctx.record("secondStart", started.body);
    ctx.expect(started.status === 200 && id !== "" && id !== intakeId, "a new intake");
    await ctx.go(`/c/demo/intake/${id}`);

    return id;
  });

  await ctx.step("second intake: none of the basics is asked", async () => {
    const { said } = await converse(ctx, second);
    const topics = said.map((line) => topicOf(line) ?? "-");
    const rows = await ctx.query<{ facts: { asked?: string[] } }>(
      "select facts from intakes where id = $1",
      second,
    );
    const asked = rows[0]?.facts.asked ?? [];

    ctx.record("second", { intakeId: second, said, topics, asked });
    await ctx.shot("second-offered");
    ctx.expect(
      (await page.locator(`[data-intake="${second}"]:not(section)`).count()) > 0,
      "the times were offered",
    );
    ctx.expect(
      !basicTopics.some((topic) => topics.includes(topic)),
      `no basics question (${topics.join(", ")})`,
    );
    ctx.expect(!asked.some((key) => basicKeys.includes(key)), "no basics key recorded as asked");
  });
}
