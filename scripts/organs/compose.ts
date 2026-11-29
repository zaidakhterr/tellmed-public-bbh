/**
 * Composes the clinic's organ layers from the atlas playground's data (read only,
 * `f13-diagram/playground/public/atlas/`). The playground and the app's v2 layers share
 * one frame (x −101.2 to 101.2, y 0 to 481.2; the right patella, the sternum and the right
 * hand land within 0.15 units of each other), so a playground file's own placement matrix
 * is the whole mapping. It is baked into the path data here: `partsUnder` asks
 * `isPointInFill` with frame points, which only works when a path has no transform.
 *
 * One figure per view: every organ (`level: "part"` of the organ systems), drawn from the
 * files the manifest lists for it in that view, the deep organs first (behind), and the
 * body's outline underneath as a pale, unnamed landmark.
 */
import { z } from "zod";

const box = z.array(z.number()).length(4);

const fileSchema = z.object({
  url: z.string(),
  kind: z.string(),
  system: z.string(),
  view: z.enum(["front", "back"]),
  viewBox: z.array(z.number()),
  place: z.union([
    z.object({ matrix: z.array(z.number()).length(6) }),
    z.object({ rect: z.array(z.number()).length(4) }),
  ]),
  checked: z.boolean().optional(),
});

const appearance = z.object({ geometry: z.array(z.string()) });

const nodeSchema = z.object({
  id: z.string(),
  level: z.string(),
  system: z.string(),
  name: z.object({ en: z.string(), de: z.string() }),
  views: z.object({ front: appearance.optional(), back: appearance.optional() }),
});

export const playgroundManifest = z.object({
  frame: box,
  files: z.record(z.string(), fileSchema),
  nodes: z.array(nodeSchema),
});

export type PlaygroundManifest = z.infer<typeof playgroundManifest>;

type PlaygroundFile = z.infer<typeof fileSchema>;

export type View = "front" | "back";

/** The organ systems drawn, the first one behind. */
export const organSystems = ["organs-deep", "organs"];

/** The file whose outline lies under the organs, per view. */
export const outlineFile: Record<View, string> = {
  front: "f13-body-regions-front",
  back: "f13-body-regions-back",
};

/** The matrix [a, b, c, d, e, f] that takes a file's coordinates onto the frame (as the playground's `placement`). */
export function placement(file: PlaygroundFile): number[] {
  if ("matrix" in file.place) return file.place.matrix;

  const [x = 0, y = 0, w = 1, h = 1] = file.place.rect;
  const [vx = 0, vy = 0, vw = 1, vh = 1] = file.viewBox;
  const s = Math.min(w / vw, h / vh);

  return [s, 0, 0, s, x + (w - vw * s) / 2 - vx * s, y + (h - vh * s) / 2 - vy * s];
}

function rounded(value: number) {
  return String(Number(value.toFixed(2)));
}

/** How many numbers each path command takes, and which of them are x (0), y (1) or a length (2). */
const operands = new Map([
  ["M", [0, 1]],
  ["L", [0, 1]],
  ["T", [0, 1]],
  ["H", [0]],
  ["V", [1]],
  ["C", [0, 1, 0, 1, 0, 1]],
  ["S", [0, 1, 0, 1]],
  ["Q", [0, 1, 0, 1]],
  ["Z", []],
]);

/**
 * Path data under a uniform scale and a shift ([s, 0, 0, s, e, f]): absolute coordinates
 * move and scale, relative ones only scale. Arcs are refused (none of the organ files has one).
 */
export function placePath(d: string, matrix: readonly number[]): string {
  const [s = 1, b = 0, c = 0, sy = 1, e = 0, f = 0] = matrix;

  if (b !== 0 || c !== 0 || s !== sy)
    throw new Error(`not a uniform placement: ${matrix.join(" ")}`);

  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? [];
  const out: string[] = [];
  let index = 0;
  let command = "";

  while (index < tokens.length) {
    const token = tokens[index] ?? "";

    if (/[a-zA-Z]/.test(token)) {
      command = token;
      index += 1;
    } else if (!command) throw new Error(`path data starts with a number: ${d.slice(0, 20)}`);

    const upper = command.toUpperCase();
    const kinds = operands.get(upper);

    if (!kinds) throw new Error(`path command ${command} is not handled`);

    const relative = command !== upper;

    const numbers = kinds.map((kind, offset) => {
      const value = Number(tokens[index + offset]);

      if (Number.isNaN(value)) throw new Error(`path command ${command} is short of numbers`);

      if (kind === 2 || relative) return rounded(value * s);

      return rounded(value * s + (kind === 0 ? e : f));
    });

    out.push(`${command}${numbers.join(" ")}`);
    index += kinds.length;

    // A repeated moveto is a lineto.
    if (upper === "M") command = relative ? "l" : "L";

    if (upper === "Z" && index < tokens.length && !/[a-zA-Z]/.test(tokens[index] ?? "")) {
      throw new Error("numbers after a closepath");
    }
  }

  return out.join("");
}

function attribute(tag: string, name: string) {
  return new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
}

/** The `<g data-node>` groups of an SVG text by node id, each with its paths' tags (inner groups included). */
export function nodeGroups(svg: string) {
  const groups = new Map<string, string[][]>();
  const open: { node: string | undefined; paths: string[] }[] = [];

  for (const match of svg.matchAll(/<\/g>|<g\b[^>]*>|<path\b[^>]*>/g)) {
    const tag = match[0];

    if (tag === "</g>") {
      const closed = open.pop();

      if (closed?.node) groups.set(closed.node, [...(groups.get(closed.node) ?? []), closed.paths]);

      continue;
    }

    if (tag.startsWith("<g")) {
      open.push({ node: attribute(tag, "data-node"), paths: [] });
      continue;
    }

    for (const each of open) each.paths.push(tag);
  }

  return new Map([...groups].map(([node, lists]) => [node, lists.flat()]));
}

const kept = ["fill", "stroke", "fill-rule"];

/** One `<path>` tag on the frame: its data placed, its stroke width scaled, nothing else of the source. */
export function placedPathTag(tag: string, matrix: readonly number[]) {
  const d = attribute(tag, "d");

  if (!d) return "";

  const scale = matrix[0] ?? 1;
  const width = attribute(tag, "stroke-width");

  const attributes = kept.flatMap((name) => {
    const value = attribute(tag, name);

    return value === undefined ? [] : [`${name}="${value}"`];
  });

  if (width !== undefined) attributes.push(`stroke-width="${rounded(Number(width) * scale)}"`);

  return `<path ${attributes.join(" ")} d="${placePath(d, matrix)}"/>`;
}

export type OrganPart = { id: string; name: string };

export type ComposedView = { svg: string; parts: OrganPart[] };

/**
 * Left out: the atlas is one male body, and the clinic must not read "prostate" under a mark
 * on any patient's pelvis.
 */
export const leftOut = /prostate|testis|epididymis|deferent-duct|seminal-vesicle|penis/;

function escaped(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
}

/**
 * One view's organ figure (viewBox = the frame) and the organs it names. Groups follow the
 * files (the deep organs' first, then each system's in manifest order, where finer drawings come
 * later), so what lies in front is drawn last. Each `<g data-part>` carries its English name in
 * `data-name`, so the page needs no list besides the figure. `read` returns a playground file's
 * text by its manifest URL (`atlas/files/…`).
 */
export function composeView(
  manifest: PlaygroundManifest,
  view: View,
  read: (url: string) => string,
): ComposedView {
  const organs = new Map(
    manifest.nodes.flatMap((node) =>
      node.level === "part" &&
      organSystems.includes(node.system) &&
      node.views[view] &&
      !leftOut.test(node.id)
        ? [[node.id, node]]
        : [],
    ),
  );

  const wanted = new Map<string, Set<string>>();

  for (const organ of organs.values()) {
    for (const file of organ.views[view]?.geometry ?? []) {
      wanted.set(file, (wanted.get(file) ?? new Set()).add(organ.id));
    }
  }

  const files = Object.entries(manifest.files).toSorted(
    ([, first], [, second]) =>
      organSystems.indexOf(first.system) - organSystems.indexOf(second.system),
  );

  const groups: string[] = [];
  const parts = new Map<string, OrganPart>();

  for (const [id, file] of files) {
    const ids = wanted.get(id);

    if (!ids || file.view !== view) continue;

    const matrix = placement(file);

    for (const [node, tags] of nodeGroups(read(file.url))) {
      const organ = organs.get(node);

      if (!organ || !ids.has(node) || tags.length === 0) continue;

      const paths = tags.map((tag) => placedPathTag(tag, matrix)).join("");

      groups.push(`<g data-part="${node}" data-name="${escaped(organ.name.en)}">${paths}</g>`);
      parts.set(node, { id: node, name: organ.name.en });
    }
  }

  const outline = manifest.files[outlineFile[view]];
  const underlay: string[] = [];

  if (outline) {
    const matrix = placement(outline);
    const svg = read(outline.url);
    const group = /<g\b[^>]*class="body-underlay"[^>]*>([\s\S]*?)<\/g>/.exec(svg)?.[1] ?? "";

    for (const match of group.matchAll(/<path\b[^>]*>/g)) {
      const d = attribute(match[0], "d");

      if (d) underlay.push(`<path d="${placePath(d, matrix)}"/>`);
    }
  }

  const [x, y, width, height] = manifest.frame;

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${width} ${height}" data-view="${view}">`,
    `<g data-role="underlay" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="0.4">${underlay.join("")}</g>`,
    ...groups,
    "</svg>",
    "",
  ].join("\n");

  return { svg, parts: [...parts.values()] };
}
