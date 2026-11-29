/**
 * The pipeline's one F13 step: sends a reference picture with a few words and saves the drawing.
 * The as-run `produce.py` scripts call it (it replaces the scripts' own F13 callers, so no
 * endpoint is written anywhere in the pipeline). The key and the endpoint come from the root
 * `.env` through `@tellmed/partners`, as for every other F13 call of the repo.
 *
 *   node --env-file-if-exists=.env f13-diagram/pipeline/f13-request.ts \
 *     <stage dir> <slug> <words> [--ref picture.png] [--labels]
 *
 * Writes `<stage dir>/raw/<slug>.svg` and appends one line to `<stage dir>/requests.jsonl`.
 * Refuses a slug that already has an answer. Exit codes as the as-run callers expect: 3 when
 * F13 has no key or refuses it, 4 when no drawing came back.
 */

import { existsSync } from "node:fs";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { espresso, PartnerNotConfigured } from "@tellmed/partners";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { ref: { type: "string" }, labels: { type: "boolean", default: false } },
});

const [stage, slug, words] = positionals;

if (!stage || !slug || !words) {
  console.error("usage: f13-request.ts <stage dir> <slug> <words> [--ref picture.png] [--labels]");
  process.exit(2);
}

const raw = join(stage, "raw", `${slug}.svg`);

if (existsSync(raw)) {
  console.error(`${raw} exists; pick a new slug`);
  process.exit(2);
}

const reference = values.ref ? new Uint8Array(await readFile(values.ref)) : undefined;
const at = new Date().toISOString();

try {
  const picture = await espresso.draw(words, { reference, labels: values.labels });

  await mkdir(join(stage, "raw"), { recursive: true });
  await writeFile(raw, picture.svg);
  await appendFile(
    join(stage, "requests.jsonl"),
    `${JSON.stringify({ at, slug, words, ref: values.ref ?? null, labels: values.labels, seconds: picture.milliseconds / 1000, attempts: picture.attempts })}\n`,
  );
  console.log(
    `${slug}: ${(picture.milliseconds / 1000).toFixed(2)} s, ${picture.svg.length} bytes`,
  );
} catch (error) {
  await appendFile(
    join(stage, "requests.jsonl"),
    `${JSON.stringify({ at, slug, words, ref: values.ref ?? null, error: String(error) })}\n`,
  );

  if (error instanceof PartnerNotConfigured || /\b(401|403)\b/.test(String(error))) {
    console.error("AUTH FAILED", String(error));
    process.exit(3);
  }

  console.error(String(error));
  process.exit(4);
}
