// Conversation order: three scripted patients answer the agent by topic. No intake question is
// asked twice, medicines and allergies come before the times, and the times come only after the
// body picture was marked (runs 1 and 2) or the patient closed it without a pin and carried on
// (run 3, which also dodges the medicines question).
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

const runs = [
  { variant: 0, skipBody: 0 },
  { variant: 1, skipBody: 0 },
  { variant: 2, skipBody: 1 },
];

export default async function conversation(ctx: DriveContext) {
  const language = lang(ctx);
  const results: object[] = [];

  for (const [index, options] of runs.entries()) {
    await ctx.step(
      `run ${index + 1}: variant ${options.variant}, skip body ${options.skipBody}`,
      async () => {
        // A new patient each run: the last run's sign-in would skip the phone form.
        await ctx.context.clearCookies();

        const { intakeId } = await startAsNewPatient(ctx);
        const card = ctx.page.locator(`[data-intake="${intakeId}"]:not(section)`);
        const { said, pinned } = await converse(ctx, intakeId, options);

        await ctx.shot(`run-${index + 1}-offered`);

        const rows = await ctx.query<{ facts: Record<string, string | string[] | undefined> }>(
          "select facts from intakes where id = $1",
          intakeId,
        );
        const facts = rows[0]?.facts ?? {};
        const topics = said.map((line) => topicOf(line) ?? "-");
        const repeated = repeatedTopics(said);
        const basics = await patientBasics(ctx, intakeId);

        results.push({ intakeId, said, topics, facts, pinned, basics });
        ctx.record("runs", results);
        ctx.expect((await card.count()) > 0, `run ${index + 1}: the times were offered`);
        ctx.expect(
          repeated.length === 0,
          `run ${index + 1}: no question twice (repeated: ${repeated.join(", ")})`,
        );

        for (const fact of ["medications", "allergies"]) {
          const known = Boolean(facts[fact]);

          ctx.expect(
            known || topics.includes(fact),
            `run ${index + 1}: ${fact} answered or asked before the times`,
          );
        }

        ctx.expect(
          basicTopics.every((topic) => topics.indexOf(topic) > topics.indexOf("allergies")),
          `run ${index + 1}: name, date of birth, height and weight asked after the medical questions`,
        );
        ctx.expect(
          basics?.name === expectedBasics.name || options.variant === 2,
          `run ${index + 1}: name saved`,
        );

        if (options.variant === 2) {
          // Only an age was given: no date is made up, the age is kept in the facts.
          ctx.expect(
            basics?.dateOfBirth === null && facts.age === "34",
            `run ${index + 1}: an age stays an age (dob ${basics?.dateOfBirth}, age ${facts.age})`,
          );
          ctx.expect(
            Math.abs((basics?.heightCm ?? 0) - 179) <= 2 &&
              Math.abs((basics?.weightKg ?? 0) - 77.5) <= 1.5,
            `run ${index + 1}: spoken height and weight converted (${basics?.heightCm} cm, ${basics?.weightKg} kg)`,
          );
        } else {
          ctx.expect(
            basics?.dateOfBirth === expectedBasics.dateOfBirth &&
              basics.heightCm === expectedBasics.heightCm &&
              basics.weightKg === expectedBasics.weightKg,
            `run ${index + 1}: date of birth, height and weight saved (${JSON.stringify(basics)})`,
          );
        }

        if (options.skipBody > 0) {
          ctx.expect(
            !pinned && facts.body_map === "declined",
            `run ${index + 1}: no pin, body picture declined`,
          );
        } else {
          ctx.expect(
            pinned && facts.body_map === "marked",
            `run ${index + 1}: pin dropped, body picture marked`,
          );
        }
      },
    );
  }

  ctx.record("runs", results);
}
