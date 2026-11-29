/**
 * `pnpm diagram:import <atlas folder> [--version v2] [--tolerance 0.08]`: builds
 * the whole-body layers of a diagram version from a stitched body atlas, the
 * "f13-atlas/0.1" folder of F13 Espresso tiles drawn from BodyParts3D renders.
 * Makes no F13 call. The atlas folder is only read; pass a frozen copy.
 *
 * Writes into f13-diagram/<version>/: frame.json (the same box as v1; `start`
 * is a point on both the front and the back outline), svg/<id>.svg,
 * prompts/<id>.json (hand-fixed, so `pnpm diagram` never asks F13 for them) and
 * import.json (what was read and how it was thinned). Then run
 * `pnpm diagram --offline --version <version>` to write manifest.ts.
 *
 * Each layer keeps the atlas's checked state per tile: a tile the atlas did not
 * check keeps `data-checked="false"`, a dashed frame (`data-role="unchecked"`)
 * and its name in the layer's note.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import {
  type AtlasLayerFile,
  absolutePath,
  keptIndices,
  layerSvgSource,
  outlineCrossing,
  type Point,
  pathPoints,
  polyline,
  readAtlasSvg,
  type Segment,
  simplified,
  startedAt,
} from "./diagram/atlas.ts";
import {
  diagramVersion,
  type Frame,
  layerEntry,
  type Prompt,
  repoRoot,
  versionFolder,
} from "./diagram/lib.ts";
import { readInside, writeInside } from "./diagram/paths.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    version: { type: "string", default: "v2" },
    tolerance: { type: "string", default: "0.08" },
  },
});

const atlas = positionals[0];

if (!atlas) throw new Error("usage: pnpm diagram:import <atlas folder> [--version v2]");

if (values.version === "v1") throw new Error("v1 is F13's own drawings; import into a new version");

const tolerance = Number(values.tolerance);

// The version is checked (v and a number) and its folder must stay in f13-diagram/.
const folder = await versionFolder(values.version);
const atlasFolder = resolve(atlas);
const frameBox = { left: -101.2, right: 101.2, top: 0, bottom: 481.2 };
const frameViewBox = [frameBox.left, frameBox.top, frameBox.right - frameBox.left, frameBox.bottom];

const manifestSchema = z.object({
  format: z.literal("f13-atlas/0.1"),
  frame: z.array(z.number()),
  pose: z.string(),
  licence: z.string(),
  passRule: z.string(),
  figures: z.array(
    z.object({
      id: z.string(),
      file: z.string(),
      system: z.string(),
      view: z.enum(["front", "back"]),
      tile: z.string().optional(),
      checked: z.boolean(),
      state: z.string(),
      matched: z.number(),
      structures: z.number(),
      note: z.string().default(""),
    }),
  ),
});

const manifestText = await readInside(atlasFolder, "manifest.json");
const manifest = manifestSchema.parse(JSON.parse(manifestText));

if (manifest.frame.join(" ") !== frameViewBox.join(" ")) {
  throw new Error(`the atlas frame ${manifest.frame.join(" ")} is not the app's frame`);
}

const credit =
  "BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International";

type Paint = { fill: string; stroke: string; width: number };

type Planned = {
  id: string;
  order: number;
  file: string;
  system: string;
  view: "front" | "back";
  name: string;
  nameDe: string;
  stack: boolean;
  paint: Paint;
  what: string;
};

const bones: Paint = { fill: "#f1ebdd", stroke: "#8a7f72", width: 0.22 };
const muscles: Paint = { fill: "#e8d2c6", stroke: "#9b7466", width: 0.2 };
const surface: Paint = { fill: "#f8efe7", stroke: "#cdb9a6", width: 0.3 };

const planned: Planned[] = [
  {
    id: "skeleton",
    order: 1,
    file: "skeleton-front.svg",
    system: "skeleton",
    view: "front",
    name: "Skeleton",
    nameDe: "Skelett",
    stack: true,
    paint: bones,
    what: "The skeleton from the front, every bone and cartilage BodyParts3D draws at this size",
  },
  {
    id: "muscles",
    order: 2,
    file: "muscles-front.svg",
    system: "muscles",
    view: "front",
    name: "Muscles",
    nameDe: "Muskeln",
    stack: true,
    paint: muscles,
    what: "The surface muscles from the front",
  },
  {
    id: "body-front",
    order: 3,
    file: "body-regions-front.svg",
    system: "body",
    view: "front",
    name: "Body surface",
    nameDe: "Körperoberfläche",
    stack: false,
    paint: surface,
    what: "The body surface from the front, cut into 30 regions at bone landmarks",
  },
  {
    id: "skeleton-back",
    order: 4,
    file: "skeleton-back.svg",
    system: "skeleton",
    view: "back",
    name: "Skeleton, back",
    nameDe: "Skelett, Rücken",
    stack: false,
    paint: bones,
    what: "The skeleton from behind",
  },
  {
    id: "muscles-back",
    order: 5,
    file: "muscles-back.svg",
    system: "muscles",
    view: "back",
    name: "Muscles, back",
    nameDe: "Muskeln, Rücken",
    stack: false,
    paint: muscles,
    what: "The surface muscles from behind",
  },
  {
    id: "body-back",
    order: 6,
    file: "body-regions-back.svg",
    system: "body",
    view: "back",
    name: "Body surface, back",
    nameDe: "Körperoberfläche, Rücken",
    stack: false,
    paint: surface,
    what: "The body surface from behind, cut into 30 regions at bone landmarks",
  },
];

/** The back regions say "-back" in every id; a region id names the same place in both views (SPEC 2.1). */
function backRegionId(id: string) {
  const plain = id.replace(/-back$/, "");

  return plain
    .replace(/-chest$/, "-upper-back")
    .replace(/-abdomen$/, "-lower-back")
    .replace(/-pelvis$/, "-buttock");
}

function regionFigure(file: string) {
  const figure = manifest.figures.find((each) => each.file === file);

  if (!figure) throw new Error(`${file}: no figure in the atlas manifest`);

  return figure;
}

function tileFigure(entry: Planned, tile: string) {
  const figure = manifest.figures.find(
    (each) => each.system === entry.system && each.view === entry.view && each.tile === tile,
  );

  if (!figure) throw new Error(`${entry.file}: tile ${tile} has no figure in the atlas manifest`);

  return figure;
}

/** The longest loop of an outline, thinned a little: it is drawn behind everything. */
function mainLoop(outline: Segment[]) {
  const loops = polyline(outline).toSorted((first, second) => second.length - first.length);
  const loop = loops[0] ?? [];

  return keptIndices([...loop, loop[0] ?? { x: 0, y: 0 }], 0.1)
    .slice(0, -1)
    .flatMap((index) => loop[index] ?? []);
}

const read = new Map<string, AtlasLayerFile>();

for (const entry of planned) {
  // A file the atlas manifest names must be in the atlas folder (symlinks resolved).
  read.set(entry.id, readAtlasSvg(await readInside(atlasFolder, entry.file), "regions"));
}

const frontOutline = read.get("body-front")?.outline;
const backOutline = read.get("body-back")?.outline;

if (!frontOutline || !backOutline) throw new Error("the body region files carry no outline");

const front = mainLoop(frontOutline);
const back = mainLoop(backOutline);

// A point on both outlines, away from the midline: there `start.x` is not zero, so v1's
// registration check (start x and y must give the same scale) is a real check.
const crossing = outlineCrossing(front, back, (point) => Math.abs(point.x) > 8 && point.y > 40);

if (!crossing) throw new Error("the front and back outlines never cross away from the midline");

const start: Point = {
  x: Number(crossing.point.x.toFixed(1)),
  y: Number(crossing.point.y.toFixed(1)),
};

const outlines = {
  front: absolutePath(startedAt(front, crossing.firstEdge, start), 1),
  back: absolutePath(startedAt(back, crossing.secondEdge, start), 1),
};

const frame: Frame = { ...frameBox, start };
const snapshot = createHash("sha256").update(manifestText).digest("hex");

await writeInside(folder, "frame.json", `${JSON.stringify(frame, null, 2)}\n`);

const report = [];

for (const entry of planned) {
  const file = read.get(entry.id);

  if (!file) continue;

  const region = entry.system === "body";

  const tiles = file.tiles.map((tile) => {
    const figure = region ? regionFigure(entry.file) : tileFigure(entry, tile.id);

    return { id: tile.id, checked: figure.checked, pieces: tile.pieces, figure };
  });

  const rename = new Map<string, string>();

  if (region && entry.view === "back") {
    for (const tile of tiles) {
      for (const piece of tile.pieces) {
        if (piece.owner.kind === "part") rename.set(piece.owner.id, backRegionId(piece.owner.id));
      }
    }
  }

  const unchecked = tiles.flatMap((tile) =>
    tile.checked ? [] : [`${tile.id} (${tile.figure.matched}/${tile.figure.structures})`],
  );

  const checkedCount = tiles.length - unchecked.length;

  const description = [
    `${entry.what}.`,
    "Drawn by F13 Espresso from orthographic renders of BodyParts3D 4.0 meshes on one pose",
    region ? "" : `(${tiles.length} tiles, stitched),`,
    "with structures named from the dataset by overlap.",
    region
      ? `${tiles[0]?.figure.matched} of ${tiles[0]?.figure.structures} regions in place.`
      : `${checkedCount} of ${tiles.length} tiles checked against the dataset; the others carry a dashed frame.`,
    `Imported into the TellMed frame by scripts/diagram-import.ts, straight runs thinned to ${tolerance} units.`,
    `${credit}.`,
  ]
    .filter(Boolean)
    .join(" ");

  const svg = layerSvgSource(
    {
      view: entry.view,
      system: entry.system,
      title: `${entry.name} (BodyParts3D, drawn by F13)`,
      description,
      body: entry.view === "front" ? outlines.front : outlines.back,
      bodyPaint: { fill: "#fbf8f4", stroke: "#b9a898", width: 0.5 },
      tiles,
      paint: entry.paint,
      rename,
      tolerance,
    },
    frameViewBox,
  );

  const note = region
    ? `Where on the body, not anatomy: 30 regions cut by script at bone landmarks of the 3D pose and drawn by F13; ${tiles[0]?.figure.state ?? "unchecked"} (${tiles[0]?.figure.matched}/${tiles[0]?.figure.structures} regions in place).`
    : [
        `${checkedCount} of ${tiles.length} tiles checked against BodyParts3D.`,
        unchecked.length > 0
          ? `Unchecked, with a dashed frame: ${unchecked.join(", ")} (named structures there are each in place; the tile misses some).`
          : "",
        entry.system === "muscles" ? "Partly unchecked: use as a guide, not for diagnosis." : "",
      ]
        .filter(Boolean)
        .join(" ");

  const prompt: Prompt = {
    id: entry.id,
    kind: "layer",
    order: entry.order,
    name: entry.name,
    nameDe: entry.nameDe,
    request: `Not one request: ${region ? "1 F13 Espresso drawing" : `${tiles.length} F13 Espresso drawings`} of BodyParts3D renders, ${region ? "" : "stitched and "}imported by scripts/diagram-import.ts (see README.md).`,
    reference: null,
    options: { photo: false, labels: false, language: "en" },
    view: entry.view,
    stack: entry.stack,
    context: [],
    profile: [],
    regions: [],
    handFixed: true,
    note,
  };

  // The layer must pass the generator's own frame check before anything about it is kept.
  const checked = layerEntry(prompt, svg, frame, 0);

  if (checked.scale !== 1) throw new Error(`${entry.id}: scale ${checked.scale}, not 1`);

  const { regions: _regions, ...saved } = prompt;

  await writeInside(folder, join("svg", `${entry.id}.svg`), svg);
  await writeInside(
    folder,
    join("prompts", `${entry.id}.json`),
    `${JSON.stringify(saved, null, 2)}\n`,
  );

  const paths = tiles.flatMap((tile) => tile.pieces.flatMap((piece) => piece.paths));
  const before = paths.flatMap((path) => path.segments);
  const after = paths.flatMap((path) => simplified(path.segments, tolerance));

  report.push({
    id: entry.id,
    source: entry.file,
    bytes: Buffer.byteLength(svg),
    tiles: tiles.length,
    checkedTiles: checkedCount,
    unchecked,
    parts: checked.parts.length,
    segmentsBefore: before.length,
    segmentsAfter: after.length,
    points: pathPoints(after).length,
  });

  console.log(
    `${entry.id}: ${Math.round(Buffer.byteLength(svg) / 1024)} KB, ${checked.parts.length} parts, ${checkedCount}/${tiles.length} tiles checked, segments ${before.length} -> ${after.length}`,
  );
}

await writeInside(
  folder,
  "import.json",
  `${JSON.stringify(
    {
      format: manifest.format,
      atlasManifestSha256: snapshot,
      pose: manifest.pose,
      licence: manifest.licence,
      passRule: manifest.passRule,
      tolerance,
      start,
      layers: report,
    },
    null,
    2,
  )}\n`,
);

// The JSON as Biome writes it, so `pnpm check` passes on a fresh import.
execFileSync(
  "pnpm",
  ["exec", "biome", "format", "--write", join(folder, "import.json"), join(folder, "prompts")],
  { stdio: "ignore" },
);

console.log(
  `wrote ${planned.length} layers in ${relative(repoRoot, folder)}; next: pnpm diagram --offline --version ${values.version} (the app shows ${diagramVersion})`,
);
