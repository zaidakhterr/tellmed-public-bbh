/**
 * `pnpm diagram`: draws the body diagrams with F13 from their prompt files and
 * saves them as static files, so the app never draws a body picture on the fly.
 *
 *   pnpm diagram                  redraw every diagram that is not hand-fixed
 *   pnpm diagram skeleton nerves  redraw only these (by prompt id)
 *   pnpm diagram --dry-run [ids]  print what would be sent and written; no F13 call, no writes
 *   pnpm diagram --offline        rebuild manifest.ts from the saved SVGs; no F13 call
 *   --version v2                  work on f13-diagram/v2 instead of the default version
 *
 * A prompt may name a "reference" image (PNG, JPEG or WebP, at most 5 MB, inside
 * the version folder); it is sent with the words, and F13 then draws that picture.
 *
 * Reads f13-diagram/<version>/prompts/*.json and frame.json. Writes svg/<id>.svg
 * (layers), figures/<id>.svg (figures), photo/<id>.webp and manifest.ts in the
 * same folder. A prompt with "handFixed": true is never requested or overwritten.
 * Photo layers need ImageMagick (`magick`) on the PATH.
 *
 * Every whole-body diagram F13's fast engine draws uses one body template,
 * scaled about the top of the head (0, 0) and sometimes cut off at the thighs.
 * The skeleton is drawn at scale 1, so each layer's scale is read from where its
 * body outline starts, and the generator refuses to write a layer whose outline
 * does not fit that template. Nothing is written unless every redrawn layer fits.
 */
import { execFileSync } from "node:child_process";
import { access, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { parseArgs } from "node:util";
import { espresso } from "@tellmed/partners";
import { z } from "zod";
import {
  diagramVersion,
  type FigureEntry,
  figureEntry,
  type LayerEntry,
  layerEntry,
  loadFrame,
  loadPrompts,
  loadReference,
  manifestSource,
  type Prompt,
  photoFile,
  repoRoot,
  svgPath,
  versionFolder,
} from "./diagram/lib.ts";
import { inside, outputInside, readInside, writeInside } from "./diagram/paths.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    "dry-run": { type: "boolean", default: false },
    offline: { type: "boolean", default: false },
    version: { type: "string", default: diagramVersion },
  },
});

// The version is checked (v and a number) and its folder must stay in f13-diagram/.
const folder = await versionFolder(values.version);
const frame = await loadFrame(folder);
const prompts = await loadPrompts(folder);
const known = new Set(prompts.map((entry) => entry.id));
const unknown = positionals.filter((id) => !known.has(id));

if (unknown.length > 0) throw new Error(`no prompt file for: ${unknown.join(", ")}`);

const selected = positionals.length > 0 ? new Set(positionals) : known;

/** What the last run recorded: timings and the date, which the SVGs do not hold. */
const previous = z.object({
  atlasGeneratedAt: z.string(),
  atlasLayers: z.array(z.object({ id: z.string(), milliseconds: z.number() })),
  diagramFigures: z.array(z.object({ id: z.string(), milliseconds: z.number() })).default([]),
});

async function lastRun() {
  const path = await inside(folder, "manifest.ts");

  const exists = await access(path).then(
    () => true,
    () => false,
  );

  if (!exists) return { generatedAt: new Date().toISOString(), milliseconds: new Map() };

  const manifest = previous.parse(await import(path));
  const timed = [...manifest.atlasLayers, ...manifest.diagramFigures];

  return {
    generatedAt: manifest.atlasGeneratedAt,
    milliseconds: new Map(timed.map((entry) => [entry.id, entry.milliseconds])),
  };
}

const last = await lastRun();
const toDraw = prompts.filter((entry) => selected.has(entry.id) && !entry.handFixed);
const kept = prompts.filter((entry) => selected.has(entry.id) && entry.handFixed);

for (const entry of kept) console.log(`${entry.id}: hand-fixed, kept as it is`);

if (values["dry-run"]) {
  for (const entry of toDraw) {
    const photo = photoFile(entry);
    const writes = [svgPath(entry), ...(photo ? [join("photo", photo)] : [])].join(" and ");
    const reference = await loadReference(folder, entry);

    const attached = reference
      ? `, attaching ${reference.path} (${reference.type}, ${Math.ceil(reference.bytes.byteLength / 1024)} KB)`
      : "";

    console.log(
      `${entry.id}: would send ${JSON.stringify(entry.request)} with ${JSON.stringify(entry.options)}${attached}; writes ${writes}`,
    );
  }
}

/** Freshly drawn SVGs and photos by id; everything else is read from disk. */
const drawn = new Map<string, { svg: string; photo?: string; milliseconds: number }>();

if (!values["dry-run"] && !values.offline) {
  if (toDraw.some((entry) => entry.options.photo)) {
    try {
      execFileSync("magick", ["-version"], { stdio: "ignore" });
    } catch {
      throw new Error("photo layers need ImageMagick: put `magick` on the PATH, or leave them out");
    }
  }

  for (const entry of toDraw) {
    const reference = await loadReference(folder, entry);

    const picture = await espresso.draw(entry.request, {
      ...entry.options,
      reference: reference?.bytes,
    });

    if (entry.options.photo && !picture.photo) throw new Error(`${entry.id}: F13 sent no photo`);

    drawn.set(entry.id, picture);
    console.log(`${entry.id}: ${picture.milliseconds} ms`);
  }
}

async function savedSvg(entry: Prompt) {
  return drawn.get(entry.id)?.svg ?? readInside(folder, svgPath(entry));
}

const layers: LayerEntry[] = [];
const figures: FigureEntry[] = [];

// Build every entry before writing anything: a layer that no longer fits the frame stops the run here.
for (const entry of prompts) {
  const svg = await savedSvg(entry).catch(() => null);

  if (svg === null) {
    // A new prompt has no saved SVG until its first live run; only a dry run gets here with one.
    if (values["dry-run"]) {
      console.log(`${entry.id}: no saved SVG yet, left out of the dry-run manifest`);
      continue;
    }

    throw new Error(
      `${entry.id}: no saved SVG at ${svgPath(entry)}; draw it with pnpm diagram ${entry.id}`,
    );
  }

  const milliseconds = drawn.get(entry.id)?.milliseconds ?? last.milliseconds.get(entry.id) ?? 0;

  if (entry.kind === "layer") layers.push(layerEntry(entry, svg, frame, milliseconds));
  else figures.push(figureEntry(entry, svg, milliseconds));
}

if (values["dry-run"]) {
  console.log(
    `manifest would hold ${layers.length} layers and ${figures.length} figures; nothing written`,
  );
} else {
  const scratch = await mkdtemp(join(tmpdir(), "diagram-"));

  for (const entry of prompts) {
    const picture = drawn.get(entry.id);

    if (!picture) continue;

    // Every file written stays in the version folder, symlinks resolved.
    await writeInside(folder, svgPath(entry), picture.svg);

    const photo = photoFile(entry);

    if (photo && picture.photo) {
      const png = join(scratch, `${entry.id}.png`);

      const target = await outputInside(folder, join("photo", photo));

      await writeFile(png, Buffer.from(picture.photo, "base64"));
      execFileSync("magick", [png, "-resize", "900x", "-quality", "82", target]);
    }
  }

  const generatedAt = drawn.size > 0 ? new Date().toISOString() : last.generatedAt;

  const manifest = await writeInside(
    folder,
    "manifest.ts",
    manifestSource(frame, layers, figures, generatedAt),
  );

  execFileSync("pnpm", ["exec", "biome", "format", "--write", manifest], { stdio: "ignore" });
  console.log(
    `wrote ${drawn.size} drawings and manifest.ts (${layers.length} layers, ${figures.length} figures) in ${relative(repoRoot, folder)}`,
  );
}
