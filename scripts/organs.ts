/**
 * `pnpm organs`: writes the clinic's organ layers (apps/web/src/atlas/organs/*.svg) from the
 * atlas playground's data, which it only reads. Run it again when that data changes;
 * `scripts/organs.test.ts` fails while the written files are out of date.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { organOutputs, organsFolder } from "./organs/outputs.ts";

await mkdir(organsFolder, { recursive: true });

for (const [name, composed] of await organOutputs()) {
  await writeFile(join(organsFolder, name), composed.svg);
  console.log(
    `${name}: ${composed.parts.length} organs, ${Math.round(composed.svg.length / 1024)} KB`,
  );
}
