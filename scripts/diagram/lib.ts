/**
 * The pure half of the diagram generator: reading prompt files and saved SVGs,
 * fitting a layer to the body frame, and writing the manifest's source. Nothing
 * here calls F13; `scripts/diagram.ts` does that.
 */
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { espresso } from "@tellmed/partners";
import { z } from "zod";
import { checkedVersion, inside, readInside, readLimited, versionFolderIn } from "./paths.ts";

/** The diagram version the generator writes. The app names its own in apps/web/src/atlas/manifest.ts. */
export const diagramVersion = "v2";

export const repoRoot = join(import.meta.dirname, "..", "..");

/** The version's folder by its text; the version name is checked first (`v` and a number). */
export function diagramFolder(version: string) {
  return join(repoRoot, "f13-diagram", checkedVersion(version));
}

/** The version's folder, also refused when a symlink takes it outside f13-diagram/. */
export function versionFolder(version: string): Promise<string> {
  return versionFolderIn(join(repoRoot, "f13-diagram"), version);
}

const prompt = z.object({
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  /** A layer of the whole-body atlas (svg/), or a regional detail figure (figures/). */
  kind: z.enum(["layer", "figure"]),
  /** Position in the manifest. */
  order: z.number(),
  name: z.string(),
  nameDe: z.string(),
  /** The exact words sent to F13. */
  request: z.string(),
  /**
   * A reference image to send with the words, as a path inside the version folder
   * (such as "references/body-front.png"). With one, F13 always returns a drawing
   * of that picture, never a textbook diagram.
   */
  reference: z.string().nullable().default(null),
  options: z.object({
    photo: z.boolean().default(false),
    labels: z.boolean().default(false),
    language: z.string().default("en"),
  }),
  view: z.enum(["front", "back"]).default("front"),
  stack: z.boolean().default(false),
  /** Pale parts drawn only to show where the layer sits; hidden when stacked. */
  context: z.array(z.string()).default([]),
  /** Parts drawn in profile that do not fit the front view; hidden when stacked. */
  profile: z.array(z.string()).default([]),
  /** Figures: the body-surface regions they detail, without side ("knee" covers left-knee and right-knee). */
  regions: z.array(z.string()).default([]),
  /** True once someone has edited the saved SVG by hand: it is never requested or overwritten again. */
  handFixed: z.boolean().default(false),
  note: z.string(),
});

export type Prompt = z.infer<typeof prompt>;

export const frameSchema = z.object({
  left: z.number(),
  right: z.number(),
  top: z.number(),
  bottom: z.number(),
  /** Where the skeleton's body outline starts; every layer's outline starts at this point, scaled. */
  start: z.object({ x: z.number(), y: z.number() }),
});

export type Frame = z.infer<typeof frameSchema>;

export async function loadFrame(folder: string): Promise<Frame> {
  return frameSchema.parse(JSON.parse(await readInside(folder, "frame.json")));
}

export async function loadPrompts(folder: string): Promise<Prompt[]> {
  const files = (await readdir(await inside(folder, "prompts"))).toSorted();
  const prompts: Prompt[] = [];

  for (const file of files) {
    if (!file.endsWith(".json")) continue;

    const parsed = prompt.parse(JSON.parse(await readInside(folder, join("prompts", file))));

    if (`${parsed.id}.json` !== file) throw new Error(`${file}: its id is "${parsed.id}"`);

    prompts.push(parsed);
  }

  return prompts.toSorted((first, second) => first.order - second.order);
}

/** Where a diagram's SVG is saved, relative to its version folder. */
export function svgPath(entry: Prompt) {
  return entry.kind === "layer"
    ? join("svg", `${entry.id}.svg`)
    : join("figures", `${entry.id}.svg`);
}

export function photoFile(entry: Prompt) {
  return entry.options.photo ? `${entry.id}.webp` : null;
}

const referenceLimit = 5 * 1024 * 1024;

/** PNG, JPEG and WebP, by the bytes they start with. */
function pictureType(bytes: Buffer) {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "png";
  }

  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";

  const riff = bytes.subarray(0, 4).toString("latin1") === "RIFF";

  if (riff && bytes.subarray(8, 12).toString("latin1") === "WEBP") return "webp";

  return null;
}

/** The prompt's reference image, read and checked against F13's rules; null when it has none. */
export async function loadReference(folder: string, entry: Prompt) {
  if (!entry.reference) return null;

  // Inside the version folder (symlinks resolved), and its size checked before it is read.
  const bytes = await readLimited(folder, entry.reference, referenceLimit).catch((error: Error) => {
    throw new Error(`${entry.id}: reference ${error.message}`);
  });

  const type = pictureType(bytes);

  if (!type)
    throw new Error(`${entry.id}: reference ${entry.reference} is not a PNG, JPEG or WebP`);

  return { path: entry.reference, type, bytes };
}

/** Furniture F13 draws in every body figure, left out of the manifest's parts. */
const hidden = new Set(["body", "key", "picture", "other-muscles"]);

function bodyGroup(svg: string) {
  const start = svg.indexOf('<g data-part="body"');

  if (start < 0) return "";

  let depth = 0;

  for (const tag of svg.slice(start).matchAll(/<\/?g\b[^>]*>/g)) {
    depth += tag[0].startsWith("</") ? -1 : 1;

    if (depth === 0) return svg.slice(start, start + (tag.index ?? 0) + tag[0].length);
  }

  return "";
}

function points(markup: string) {
  const outlines = [...markup.matchAll(/ (?:d|points)="([^"]+)"/g)].map((match) => match[1] ?? "");

  return outlines.flatMap((drawn) =>
    [...drawn.matchAll(/(-?\d+(?:\.\d+)?)[ ,](-?\d+(?:\.\d+)?)/g)].map((pair) => ({
      x: Number(pair[1]),
      y: Number(pair[2]),
    })),
  );
}

/**
 * The layer's scale against the skeleton, read from where its outline starts,
 * then checked: both coordinates of that point must agree, and every point of
 * the outline must land inside the skeleton's outline once scaled.
 */
export function registration(id: string, svg: string, frame: Frame) {
  const outline = points(bodyGroup(svg));
  const first = outline[0];

  if (!first) throw new Error(`${id}: no body outline, so it cannot be fitted to the frame`);

  const scale = first.y / frame.start.y;
  const across = first.x / frame.start.x;

  if (Math.abs(scale - across) > 0.01) {
    throw new Error(`${id}: outline starts off the template (scale ${scale} vs ${across})`);
  }

  const slack = 3;

  const outside = outline.filter(
    (point) =>
      point.x / scale < frame.left - slack ||
      point.x / scale > frame.right + slack ||
      point.y / scale < frame.top - slack ||
      point.y / scale > frame.bottom + slack,
  );

  if (outside.length > 0) {
    throw new Error(`${id}: ${outside.length} outline points fall outside the skeleton's outline`);
  }

  return Number(scale.toFixed(4));
}

function decoded(text: string) {
  return text
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'");
}

/** Label text by part id, from F13's `data-label` groups (lines joined). */
function labels(svg: string) {
  const names = new Map<string, string>();

  for (const group of svg.matchAll(/<g data-label="([^"]+)">(.*?)<\/g>/gs)) {
    const words = [...(group[2] ?? "").matchAll(/>([^<>]+)</g)].map((match) => match[1]?.trim());
    const text = decoded(words.filter(Boolean).join(" "));

    if (group[1] && text) names.set(group[1], text);
  }

  return names;
}

function fromId(id: string) {
  const words = id.replaceAll("-", " ");

  return words.charAt(0).toUpperCase() + words.slice(1);
}

function viewBox(svg: string) {
  const box =
    /viewBox="([^"]+)"/
      .exec(svg)?.[1]
      ?.split(/[\s,]+/)
      .map(Number) ?? [];

  if (box.length !== 4 || box.some(Number.isNaN)) throw new Error("picture has no viewBox");

  return box;
}

function parts(entry: Prompt, svg: string) {
  const names = labels(svg);
  const context = new Set(entry.context);

  return espresso
    .outline(svg)
    .parts.filter((id) => !hidden.has(id))
    .map((id) => ({ id, name: names.get(id) ?? fromId(id), context: context.has(id) }));
}

/** One `atlasLayers` entry, built from the prompt file and the saved SVG. */
export function layerEntry(entry: Prompt, svg: string, frame: Frame, milliseconds: number) {
  const about = espresso.outline(svg);

  return {
    id: entry.id,
    name: entry.name,
    nameDe: entry.nameDe,
    request: entry.request,
    reference: entry.reference,
    photo: photoFile(entry),
    view: entry.view,
    stack: entry.stack,
    // The photo variant is a different drawing, on its own template.
    scale: entry.options.photo ? null : registration(entry.id, svg, frame),
    viewBox: viewBox(svg),
    title: about.title,
    description: about.description,
    parts: parts(entry, svg),
    stackHides: [...entry.context, ...entry.profile],
    milliseconds,
    note: entry.note,
  };
}

/** One `diagramFigures` entry: a regional detail figure, not fitted to the body frame. */
export function figureEntry(entry: Prompt, svg: string, milliseconds: number) {
  const about = espresso.outline(svg);

  return {
    id: entry.id,
    name: entry.name,
    nameDe: entry.nameDe,
    request: entry.request,
    reference: entry.reference,
    regions: entry.regions,
    viewBox: viewBox(svg),
    title: about.title,
    description: about.description,
    parts: parts(entry, svg),
    milliseconds,
    note: entry.note,
  };
}

export type LayerEntry = ReturnType<typeof layerEntry>;

export type FigureEntry = ReturnType<typeof figureEntry>;

/** The text of manifest.ts. Formatted with Biome afterwards. */
export function manifestSource(
  frame: Frame,
  layers: LayerEntry[],
  figures: FigureEntry[],
  generatedAt: string,
) {
  return `// Written by scripts/diagram.ts from prompts/ and the saved SVGs. Run \`pnpm diagram\` again; do not edit by hand.

/** One layer of the body atlas: an F13 figure saved in ./svg (and ./photo). */
export type AtlasLayer = {
  id: string;
  /** English name, from the prompt file. */
  name: string;
  /** German name, from the prompt file. */
  nameDe: string;
  /** The exact words sent to F13. */
  request: string;
  /** Reference image sent with the words, as a path in this folder; null when none was. */
  reference: string | null;
  /** File name in ./photo when the layer is a generated photo under the drawing's labels. */
  photo: string | null;
  view: "front" | "back";
  /** Drawn in the stacked view, over the skeleton's outline. */
  stack: boolean;
  /**
   * Size of this figure against the skeleton's: the figure's coordinates divided
   * by it land in the shared frame. Null for photos, which use their own template.
   */
  scale: number | null;
  /** The figure's own viewBox: x, y, width, height. */
  viewBox: number[];
  /** F13's own <title> and <desc>. */
  title: string;
  description: string;
  /** Named parts (\`data-part\` ids); context parts are pale landmarks, not the layer's subject. */
  parts: { id: string; name: string; context: boolean }[];
  /** Part ids left out when stacked: context, or drawn in profile. */
  stackHides: string[];
  /** How long F13 took on the generating run (a repeat request is served from its cache). */
  milliseconds: number;
  note: string;
};

/** A regional detail figure saved in ./figures (a knee, a heart). It is not fitted to the body frame. */
export type DiagramFigure = {
  id: string;
  name: string;
  nameDe: string;
  request: string;
  reference: string | null;
  /** Body-surface region ids it details, without side: "knee" covers left-knee and right-knee. */
  regions: string[];
  viewBox: number[];
  title: string;
  description: string;
  parts: { id: string; name: string; context: boolean }[];
  milliseconds: number;
  note: string;
};

export const atlasGeneratedAt = "${generatedAt}";

/** The skeleton's body outline in the shared frame: x, y, width, height. */
export const atlasFrame = [${frame.left}, ${frame.top}, ${frame.right - frame.left}, ${frame.bottom - frame.top}];

export const atlasLayers: AtlasLayer[] = ${JSON.stringify(layers, null, 2)};

export const diagramFigures: DiagramFigure[] = ${JSON.stringify(figures, null, 2)};
`;
}
