/**
 * The pure half of `pnpm diagram:import`: reading a stitched body atlas (the
 * "f13-atlas/0.1" folder that F13 tiles of BodyParts3D renders were assembled
 * into), moving every path onto the body frame, simplifying it and writing the
 * hand-fixed layer SVGs of a diagram version. No F13 call, no file access here.
 */

export type Point = { x: number; y: number };

/** An affine map in SVG order: x' = a x + c y + e, y' = b x + d y + f. */
export type Matrix = [number, number, number, number, number, number];

export type Segment =
  | { command: "M"; to: Point }
  | { command: "L"; to: Point }
  | { command: "C"; first: Point; second: Point; to: Point }
  | { command: "Z" };

const identity: Matrix = [1, 0, 0, 1, 0, 0];

function numbers(text: string) {
  return [...text.matchAll(/-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/gi)].map((match) => Number(match[0]));
}

export function parseMatrix(text: string): Matrix {
  const values = numbers(text);

  if (values.length !== 6) throw new Error(`not a matrix: ${text}`);

  const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = values;

  return [a, b, c, d, e, f];
}

/** A path's `d`, which in the atlas holds only absolute M, L, C and Z. Anything else is refused. */
export function parsePath(d: string): Segment[] {
  const segments: Segment[] = [];

  for (const match of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const command = match[1] ?? "";
    const values = numbers(match[2] ?? "");
    const pairs: Point[] = [];

    for (let index = 0; index + 1 < values.length; index += 2) {
      pairs.push({ x: values[index] ?? 0, y: values[index + 1] ?? 0 });
    }

    if (command === "Z") {
      segments.push({ command: "Z" });
    } else if (command === "M" || command === "L") {
      pairs.forEach((to, index) => {
        segments.push({ command: index === 0 ? command : "L", to });
      });
    } else if (command === "C" && pairs.length % 3 === 0) {
      for (let index = 0; index < pairs.length; index += 3) {
        const [first, second, to] = pairs.slice(index, index + 3);

        if (first && second && to) segments.push({ command: "C", first, second, to });
      }
    } else {
      throw new Error(`path command ${command} is not one the atlas uses (M, L, C, Z)`);
    }
  }

  return segments;
}

export function apply(matrix: Matrix, point: Point): Point {
  const [a, b, c, d, e, f] = matrix;

  return { x: a * point.x + c * point.y + e, y: b * point.x + d * point.y + f };
}

/** Affine maps keep Bézier curves exact, so control points move like any other point. */
export function moved(segments: Segment[], matrix: Matrix): Segment[] {
  return segments.map((segment) => {
    if (segment.command === "Z") return segment;

    if (segment.command === "C") {
      return {
        command: "C",
        first: apply(matrix, segment.first),
        second: apply(matrix, segment.second),
        to: apply(matrix, segment.to),
      };
    }

    return { command: segment.command, to: apply(matrix, segment.to) };
  });
}

function distanceToLine(point: Point, start: Point, end: Point) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);

  if (length === 0) return Math.hypot(point.x - start.x, point.y - start.y);

  return Math.abs(dy * point.x - dx * point.y + end.x * start.y - end.y * start.x) / length;
}

/** Douglas-Peucker: the indices of `points` to keep, first and last always among them. */
export function keptIndices(points: Point[], tolerance: number): number[] {
  if (points.length <= 2) return points.map((_point, index) => index);

  const keep = new Set([0, points.length - 1]);
  const stack: [number, number][] = [[0, points.length - 1]];

  while (stack.length > 0) {
    const [from, to] = stack.pop() ?? [0, 0];
    const start = points[from];
    const end = points[to];

    if (!start || !end) continue;

    let farthest = -1;
    let distance = tolerance;

    for (let index = from + 1; index < to; index++) {
      const point = points[index];
      const away = point ? distanceToLine(point, start, end) : 0;

      if (away > distance) {
        distance = away;
        farthest = index;
      }
    }

    if (farthest > 0) {
      keep.add(farthest);
      stack.push([from, farthest], [farthest, to]);
    }
  }

  return [...keep].toSorted((first, second) => first - second);
}

/**
 * Drops the straight-line points that stay within `tolerance` of the line
 * through their neighbours. Only runs of L are thinned (the atlas densified its
 * cut outlines to 0.2 units); curves and the points where a run starts or ends are kept.
 */
export function simplified(segments: Segment[], tolerance: number): Segment[] {
  const result: Segment[] = [];
  let current: Point = { x: 0, y: 0 };
  let start: Point = current;
  let run: Point[] = [];

  function flush() {
    if (run.length > 1) {
      for (const index of keptIndices(run, tolerance).slice(1)) {
        const to = run[index];

        if (to) result.push({ command: "L", to });
      }
    }

    run = [];
  }

  for (const segment of segments) {
    if (segment.command === "L") {
      if (run.length === 0) run.push(current);

      run.push(segment.to);
      current = segment.to;
      continue;
    }

    flush();
    result.push(segment);

    if (segment.command === "Z") {
      current = start;
    } else {
      current = segment.to;

      if (segment.command === "M") start = segment.to;
    }
  }

  flush();

  return result;
}

/** A count of grid steps (tenths, hundredths), written short: 1.5, -.25, 3. */
function short(value: number, scale: number) {
  const text = (value / scale).toString();

  return text.replace(/^(-?)0\./, "$1.");
}

/** Numbers joined the way SVG reads them: no space before a minus, nor between two decimals. */
function joined(values: number[], scale: number) {
  let text = "";
  let previous = "";

  for (const value of values) {
    const next = short(value, scale);
    const glued = next.startsWith("-") || (next.startsWith(".") && previous.includes("."));

    text += previous === "" || glued ? next : ` ${next}`;
    previous = next;
  }

  return text;
}

/**
 * The path as relative commands, on a grid of `decimals` places. Every point is
 * rounded on its absolute position first, so no rounding error adds up along the path.
 */
export function formatPath(segments: Segment[], decimals = 1): string {
  const scale = 10 ** decimals;

  const grid = (point: Point) => ({
    x: Math.round(point.x * scale),
    y: Math.round(point.y * scale),
  });

  let current = { x: 0, y: 0 };
  let start = current;
  let text = "";
  let last = "";

  for (const segment of segments) {
    if (segment.command === "Z") {
      text += "z";
      last = "z";
      current = start;
      continue;
    }

    const to = grid(segment.to);
    const delta = (point: { x: number; y: number }) => [point.x - current.x, point.y - current.y];
    const command = segment.command.toLowerCase();

    const values =
      segment.command === "C"
        ? [...delta(grid(segment.first)), ...delta(grid(segment.second)), ...delta(to)]
        : delta(to);

    const body = joined(values, scale);
    const repeat = command === last && command !== "m";
    const glued = body.startsWith("-") || (body.startsWith(".") && /\.\d*$/.test(text));

    text += repeat ? (glued ? body : ` ${body}`) : `${command}${body}`;
    last = command;
    current = to;

    if (segment.command === "M") start = to;
  }

  return text;
}

/** Every point of the path, control points included: what a box or the frame check measures. */
export function pathPoints(segments: Segment[]): Point[] {
  return segments.flatMap((segment) => {
    if (segment.command === "Z") return [];

    if (segment.command === "C") return [segment.first, segment.second, segment.to];

    return [segment.to];
  });
}

export type Box = { left: number; top: number; right: number; bottom: number };

export function boxOf(points: Point[]): Box | undefined {
  if (points.length === 0) return undefined;

  return {
    left: Math.min(...points.map((point) => point.x)),
    top: Math.min(...points.map((point) => point.y)),
    right: Math.max(...points.map((point) => point.x)),
    bottom: Math.max(...points.map((point) => point.y)),
  };
}

/** A closed outline as a list of points, curves sampled at `steps` points each. */
export function polyline(segments: Segment[], steps = 8): Point[][] {
  const loops: Point[][] = [];
  let loop: Point[] = [];
  let current: Point = { x: 0, y: 0 };

  for (const segment of segments) {
    if (segment.command === "Z") {
      if (loop.length > 0) loops.push(loop);

      loop = [];
      continue;
    }

    if (segment.command === "M") {
      if (loop.length > 0) loops.push(loop);

      loop = [segment.to];
    } else if (segment.command === "L") {
      loop.push(segment.to);
    } else {
      for (let step = 1; step <= steps; step++) {
        const t = step / steps;
        const u = 1 - t;

        loop.push({
          x:
            u * u * u * current.x +
            3 * u * u * t * segment.first.x +
            3 * u * t * t * segment.second.x +
            t * t * t * segment.to.x,
          y:
            u * u * u * current.y +
            3 * u * u * t * segment.first.y +
            3 * u * t * t * segment.second.y +
            t * t * t * segment.to.y,
        });
      }
    }

    current = segment.to;
  }

  if (loop.length > 0) loops.push(loop);

  return loops;
}

function crossing(p: Point, q: Point, r: Point, s: Point): Point | undefined {
  const denominator = (q.x - p.x) * (s.y - r.y) - (q.y - p.y) * (s.x - r.x);

  if (denominator === 0) return undefined;

  const t = ((r.x - p.x) * (s.y - r.y) - (r.y - p.y) * (s.x - r.x)) / denominator;
  const u = ((r.x - p.x) * (q.y - p.y) - (r.y - p.y) * (q.x - p.x)) / denominator;

  if (t < 0 || t > 1 || u < 0 || u > 1) return undefined;

  return { x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) };
}

/**
 * Where two closed outlines cross, as the index of the edge in each that holds
 * the crossing. `accept` filters the candidates; the one with the smallest y wins.
 */
export function outlineCrossing(
  first: Point[],
  second: Point[],
  accept: (point: Point) => boolean,
): { point: Point; firstEdge: number; secondEdge: number } | undefined {
  let best: { point: Point; firstEdge: number; secondEdge: number } | undefined;

  for (let i = 0; i < first.length; i++) {
    const p = first[i];
    const q = first[(i + 1) % first.length];

    if (!p || !q) continue;

    for (let j = 0; j < second.length; j++) {
      const r = second[j];
      const s = second[(j + 1) % second.length];

      if (!r || !s) continue;

      const point = crossing(p, q, r, s);

      if (point && accept(point) && (!best || point.y < best.point.y)) {
        best = { point, firstEdge: i, secondEdge: j };
      }
    }
  }

  return best;
}

/** The closed outline, started at `point`, which lies on its edge `edge` (from point edge to edge + 1). */
export function startedAt(loop: Point[], edge: number, point: Point): Point[] {
  return [point, ...loop.slice(edge + 1), ...loop.slice(0, edge + 1)];
}

/** An absolute path for the body outline: `points()` in lib.ts reads plain "x y" pairs. */
export function absolutePath(loop: Point[], decimals: number) {
  const [first, ...rest] = loop;

  if (!first) return "";

  const pair = (point: Point) => `${point.x.toFixed(decimals)} ${point.y.toFixed(decimals)}`;

  return `M${pair(first)}${rest.map((point) => `L${pair(point)}`).join("")}Z`;
}

/** One `<path>` of the atlas with its own paint, in the layer's frame units once read. */
export type AtlasPath = {
  segments: Segment[];
  fill: string;
  stroke: string;
  fillRule: string;
};

/** What owns a path: a named structure, an unnamed drawing kept as it is, or the surface. */
export type Owner =
  | { kind: "part"; id: string; name: string; fma: string }
  | { kind: "unmatched"; nearest: string; status: string };

export type Piece = { owner: Owner; paths: AtlasPath[] };

export type Tile = { id: string; pieces: Piece[] };

/** A stitched atlas SVG, read into tiles of owned paths, all on the frame. */
export type AtlasLayerFile = {
  title: string;
  tiles: Tile[];
  /** The body's outline (region files only), on the frame. */
  outline: Segment[] | null;
};

function attributes(text: string) {
  const found = new Map<string, string>();

  for (const match of text.matchAll(/([a-zA-Z:-]+)="([^"]*)"/g)) {
    found.set(match[1] ?? "", match[2] ?? "");
  }

  return found;
}

type Open = { attributes: Map<string, string>; matrix: Matrix };

/**
 * Reads one atlas SVG. Paths sit in `data-tile` groups placed by a matrix
 * (skeleton and muscles), or in a file placed by the root's
 * `data-place-matrix` (the body regions). A path belongs to the nearest
 * `data-part` group, else to the nearest `data-role="unmatched"` group; the
 * regions' underlay is dropped and their outline kept apart.
 */
export function readAtlasSvg(svg: string, regionTile: string): AtlasLayerFile {
  const stack: Open[] = [];
  const tiles = new Map<string, Tile>();
  let title = "";
  let outline: Segment[] | null = null;

  for (const match of svg.matchAll(/<!--.*?-->|<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/gs)) {
    const [whole, closing, tag = "", rest = "", selfClosing] = match;

    if (whole.startsWith("<!--")) continue;

    if (closing) {
      stack.pop();
      continue;
    }

    const found = attributes(rest);
    const parent = stack.at(-1)?.matrix ?? identity;
    const own = found.get("transform") ?? found.get("data-place-matrix");
    const matrix = own ? multiply(parent, parseMatrix(own)) : parent;

    if (tag === "title" && !title) {
      title = /<title[^>]*>([^<]*)<\/title>/.exec(svg.slice(match.index))?.[1] ?? "";
    }

    if (tag === "path") {
      const chain = [...stack.map((open) => open.attributes), found];
      const segments = moved(parsePath(found.get("d") ?? ""), matrix);
      const keep = chain.find((each) => each.has("data-keep") && !each.has("data-role"));

      if (keep?.get("class") === "body-outline") outline = segments;

      if (keep) continue;

      const tileId =
        chain.findLast((each) => each.has("data-tile"))?.get("data-tile") ?? regionTile;

      const part = chain.findLast((each) => each.has("data-part"));
      const role = chain.findLast((each) => each.get("data-role") === "unmatched");

      const owner: Owner | undefined = part
        ? {
            kind: "part",
            id: part.get("data-part") ?? "",
            name: part.get("data-name") ?? "",
            fma: part.get("data-fma") ?? "",
          }
        : role
          ? {
              kind: "unmatched",
              nearest: role.get("data-nearest") ?? "",
              status: role.get("data-status") ?? "",
            }
          : undefined;

      if (!owner) throw new Error(`a path in tile ${tileId} has no part and no role`);

      const tile = tiles.get(tileId) ?? { id: tileId, pieces: [] };
      const last = tile.pieces.at(-1);
      const sameOwner = last && JSON.stringify(last.owner) === JSON.stringify(owner);

      const path = {
        segments,
        fill: found.get("fill") ?? "black",
        stroke: found.get("stroke") ?? "none",
        fillRule: found.get("fill-rule") ?? "nonzero",
      };

      if (sameOwner) last.paths.push(path);
      else tile.pieces.push({ owner, paths: [path] });

      tiles.set(tileId, tile);
    }

    if (!selfClosing && tag !== "path") stack.push({ attributes: found, matrix });
  }

  return { title, tiles: [...tiles.values()], outline };
}

function multiply(outer: Matrix, inner: Matrix): Matrix {
  const [a, b, c, d, e, f] = outer;
  const [g, h, i, j, k, l] = inner;

  return [
    a * g + c * h,
    b * g + d * h,
    a * i + c * j,
    b * i + d * j,
    a * k + c * l + e,
    b * k + d * l + f,
  ];
}

export function escaped(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export type LayerOutput = {
  view: "front" | "back";
  system: string;
  title: string;
  description: string;
  /** The body outline, already started at the frame's start point. */
  body: string;
  bodyPaint: { fill: string; stroke: string; width: number };
  tiles: { id: string; checked: boolean; pieces: Piece[] }[];
  paint: { fill: string; stroke: string; width: number };
  /** Renames part ids (the back regions), else the id stays. */
  rename: Map<string, string>;
  tolerance: number;
};

/** The layer's SVG on the frame `[-101.2, 0, 202.4, 481.2]`, with its checked state and names kept. */
export function layerSvgSource(layer: LayerOutput, frame: number[]) {
  const names = new Map<string, { name: string; points: Point[] }>();
  const unchecked: string[] = [];
  const tiles: string[] = [];

  for (const tile of layer.tiles) {
    const groups: string[] = [];
    const tilePoints: Point[] = [];

    for (const piece of tile.pieces) {
      const paths = piece.paths.map((path) => {
        const segments = simplified(path.segments, layer.tolerance);
        // The layer's own paint replaces the atlas colours; only "none" is kept per path.

        const extra = [
          path.fill === "none" ? ' fill="none"' : "",
          path.stroke === "none" ? ' stroke="none"' : "",
          path.fillRule === "nonzero" ? "" : ` fill-rule="${path.fillRule}"`,
        ].join("");

        tilePoints.push(...pathPoints(segments));

        return `<path${extra} d="${formatPath(segments)}"/>`;
      });

      if (piece.owner.kind === "part") {
        const id = layer.rename.get(piece.owner.id) ?? piece.owner.id;
        const named = names.get(id) ?? { name: piece.owner.name, points: [] };

        named.points.push(...piece.paths.flatMap((path) => pathPoints(path.segments)));
        names.set(id, named);

        const fma = piece.owner.fma ? ` data-fma="${piece.owner.fma}"` : "";

        groups.push(`<g data-part="${id}"${fma}>${paths.join("")}</g>`);
      } else {
        groups.push(
          `<g data-role="unmatched" data-status="${piece.owner.status}" data-nearest="${piece.owner.nearest}">${paths.join("")}</g>`,
        );
      }
    }

    const box = boxOf(tilePoints);

    if (!tile.checked && box) {
      unchecked.push(
        `<rect data-tile="${tile.id}" x="${box.left.toFixed(2)}" y="${box.top.toFixed(2)}" width="${(box.right - box.left).toFixed(2)}" height="${(box.bottom - box.top).toFixed(2)}"/>`,
      );
    }

    tiles.push(`<g data-tile="${tile.id}" data-checked="${tile.checked}">${groups.join("")}</g>`);
  }

  const labels = [...names].map(([id, named]) => {
    const box = boxOf(named.points);
    const x = box ? (box.left + box.right) / 2 : 0;
    const y = box ? (box.top + box.bottom) / 2 : 0;

    return `<g data-label="${id}"><text x="${x.toFixed(1)}" y="${y.toFixed(1)}">${escaped(named.name)}</text></g>`;
  });

  const paint = layer.paint;
  const body = layer.bodyPaint;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${frame.join(" ")}" data-view="${layer.view}" data-system="${layer.system}">`,
    `<title>${escaped(layer.title)}</title>`,
    `<desc>${escaped(layer.description)}</desc>`,
    `<g data-part="body" fill="${body.fill}" stroke="${body.stroke}" stroke-width="${body.width}" stroke-linejoin="round"><path d="${layer.body}"/></g>`,
    `<g data-role="drawing" fill="${paint.fill}" stroke="${paint.stroke}" stroke-width="${paint.width}" stroke-linejoin="round">`,
    ...tiles,
    "</g>",
    unchecked.length > 0
      ? `<g data-role="unchecked" fill="none" stroke="#64748b" stroke-width="0.4" stroke-dasharray="1.6 1.2">${unchecked.join("")}</g>`
      : "",
    // Names for the manifest and /dev/atlas, at each part's middle; hidden, as 230 labels at once are unreadable.
    `<g data-labels visibility="hidden" font-size="2.4" text-anchor="middle">${labels.join("")}</g>`,
    "</svg>",
    "",
  ].join("\n");
}
