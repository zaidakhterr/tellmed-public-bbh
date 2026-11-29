// Builds public/atlas/: cleaned geometry files and manifest.json, from the v1
// layers copied into src-svg/, the regional drawings in atlas-src/regions/ and
// the hand-authored tree in scripts/tree.ts. Measures boxes and anchors in
// headless Chrome (getBBox ignores strokes, so it samples along each outline).
//
//   node scripts/build-atlas.ts

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import { layerFiles, type RegionFile, type TreeNode, tree } from "./tree.ts";
import { regionFiles } from "./regions.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public/atlas");
mkdirSync(join(out, "files"), { recursive: true });

const frame = [-101.2, 0, 202.4, 481.2] as const;

/** Zoom is z = log2(CSS px per frame unit). */
const levels = { system: null, part: 1.25, detail: 2.6 } as const;

type Measured = {
  node: string;
  unmatched?: boolean;
  sides: Record<"right" | "left" | "mid", { box: number[]; anchor: number[]; anchors?: number[][]; points: number }>;
  elements: number;
  segments: number;
  dBytes: number;
};

const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox"] });
const page = await browser.newPage();
await page.setContent("<!doctype html><html><body></body></html>");

type Job = {
  svg: string;
  view: "front" | "back";
  parts: Record<string, string | null> | null;
  fill: Record<string, string>;
  stroke: Record<string, string>;
  /** layer units -> frame: x' = a*x + e, y' = a*y + f */
  place: { a: number; e: number; f: number };
  keepBodyOnly: boolean;
};

async function processSvg(job: Job): Promise<{ text: string; measured: Measured[]; viewBox: number[]; unmatchedElements: number; unmatchedSegments: number }> {
  return page.evaluate((job) => {
    document.body.innerHTML = job.svg;
    const svg = document.body.querySelector("svg") as SVGSVGElement;
    const furniture =
      '[data-labels], [data-label], [data-role="title"], [data-role="label"], [data-role="leader"], [data-role="background"], title, desc';
    for (const gone of svg.querySelectorAll(furniture)) gone.remove();
    for (const c of Array.from(svg.childNodes)) if (c.nodeType === 8) c.remove();

    // Map parts to nodes.
    for (const g of Array.from(svg.querySelectorAll("[data-node]"))) g.setAttribute("data-part", g.getAttribute("data-node") ?? "");
    for (const g of Array.from(svg.querySelectorAll("[data-part]"))) {
      const part = g.getAttribute("data-part") ?? "";
      let node: string | null | undefined;
      if (job.parts) {
        node = part === "body" ? (job.keepBodyOnly ? "body" : null) : job.keepBodyOnly ? null : job.parts[part];
        if (node === undefined) node = null;
      } else node = part === "body" || part === "key" ? null : part; // F13 figures name parts by node id
      if (!node) {
        g.remove();
        continue;
      }
      if (node === "phalanges") {
        const b = (g as SVGGElement).getBBox();
        node = b.y + b.height / 2 < 380 ? "phalanges-of-hand" : "phalanges-of-foot";
      }
      g.removeAttribute("data-part");
      g.setAttribute("data-node", node);
    }
    // Anything left outside a node group is dropped (regions keep their own furniture under data-keep).
    for (const c of Array.from(svg.children))
      if (!c.hasAttribute("data-node") && !c.hasAttribute("data-keep") && c.tagName !== "defs") c.remove();

    // Recolour.
    for (const el of Array.from(svg.querySelectorAll("[fill]"))) {
      const v = (el.getAttribute("fill") ?? "").toLowerCase();
      if (job.fill[v]) el.setAttribute("fill", job.fill[v]);
    }
    for (const el of Array.from(svg.querySelectorAll("[stroke]"))) {
      const v = (el.getAttribute("stroke") ?? "").toLowerCase();
      if (job.stroke[v]) el.setAttribute("stroke", job.stroke[v]);
    }

    // Measure in frame units.
    const { a, e, f } = job.place;
    const per = new Map<string, { pts: { x: number; y: number; w: number }[]; fills: SVGGeometryElement[]; elements: number; segments: number; dBytes: number }>();
    const flip = job.view === "back" ? -1 : 1; // patient's right is x < 0 from the front, x > 0 from the back
    for (const el of Array.from(svg.querySelectorAll<SVGGeometryElement>("[data-node] :is(path, line, polyline, polygon, circle, ellipse, rect)"))) {
      const node = el.closest("[data-node]")?.getAttribute("data-node") ?? "";
      const entry = per.get(node) ?? { pts: [], fills: [], elements: 0, segments: 0, dBytes: 0 };
      per.set(node, entry);
      entry.elements++;
      const d = el.getAttribute("d") ?? "";
      entry.dBytes += d.length;
      entry.segments += (d.match(/[MLHVCSQTAZmlhvcsqtaz]/g) ?? []).length || 1;
      const cs = getComputedStyle(el);
      const sw = cs.stroke !== "none" ? parseFloat(cs.strokeWidth) || 0 : 0;
      if (cs.fill !== "none" && cs.fill !== "rgba(0, 0, 0, 0)") entry.fills.push(el);
      const m = el.getCTM();
      const rootM = svg.getCTM();
      const toSvg = rootM && m ? rootM.inverse().multiply(m) : new DOMMatrix();
      let len = 0;
      try {
        len = el.getTotalLength();
      } catch {
        len = 0;
      }
      const steps = Math.max(8, Math.min(400, Math.ceil(len / 1.5)));
      for (let i = 0; i <= steps; i++) {
        const p = len > 0 ? el.getPointAtLength((len * i) / steps) : { x: 0, y: 0 };
        const q = new DOMPoint(p.x, p.y).matrixTransform(toSvg);
        entry.pts.push({ x: a * q.x + e, y: a * q.y + f, w: (a * sw) / 2 });
      }
    }

    const measured = [];
    for (const [node, entry] of per) {
      const sideOf = (x: number) => (x * flip < -3 ? "right" : x * flip > 3 ? "left" : "mid");
      const groups: Record<string, typeof entry.pts> = { right: [], left: [], mid: [] };
      for (const p of entry.pts) groups[sideOf(p.x)].push(p);
      const n = entry.pts.length;
      const bilateral = groups.right.length > n * 0.15 && groups.left.length > n * 0.15;
      const sets: Record<string, typeof entry.pts> = bilateral
        ? { right: groups.right.concat(groups.mid.filter((p) => p.x * flip < 0)), left: groups.left.concat(groups.mid.filter((p) => p.x * flip >= 0)) }
        : { mid: entry.pts };
      const sides: Record<string, { box: number[]; anchor: number[]; anchors: number[][]; points: number }> = {};
      for (const [side, pts] of Object.entries(sets)) {
        if (!pts.length) continue;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, cx = 0, cy = 0;
        for (const p of pts) {
          x0 = Math.min(x0, p.x - p.w); y0 = Math.min(y0, p.y - p.w);
          x1 = Math.max(x1, p.x + p.w); y1 = Math.max(y1, p.y + p.w);
          cx += p.x; cy += p.y;
        }
        cx /= pts.length; cy /= pts.length;
        // Anchor: the centroid when it lies inside a filled shape of this node, else the nearest outline point.
        let anchor = [cx, cy];
        const inFill = entry.fills.some((el) => {
          const m = el.getCTM(); const rootM = svg.getCTM();
          if (!m || !rootM) return false;
          const local = new DOMPoint((cx - e) / a, (cy - f) / a).matrixTransform(rootM.inverse().multiply(m).inverse());
          return el.isPointInFill(local);
        });
        if (!inFill) {
          let best = Infinity;
          for (const p of pts) {
            const dd = (p.x - cx) ** 2 + (p.y - cy) ** 2;
            if (dd < best) { best = dd; anchor = [p.x, p.y]; }
          }
        }
        const r = (v: number) => Math.round(v * 100) / 100;
        // Long parts get more anchors along their long axis (inside the fill), so a label stays when zoomed in.
        const extra: number[][] = [];
        const longX = x1 - x0 > y1 - y0;
        const span = longX ? x1 - x0 : y1 - y0;
        if (span > 28) {
          const n = Math.floor(span / 16);
          for (let i = 1; i < n; i++) {
            const c0 = (longX ? x0 : y0) + (span * i) / n - 4, c1 = c0 + 8;
            const slab = pts.filter((p) => (longX ? p.x : p.y) >= c0 && (longX ? p.x : p.y) < c1);
            if (slab.length < 2) continue;
            const sx = slab.reduce((a, p) => a + p.x, 0) / slab.length, sy = slab.reduce((a, p) => a + p.y, 0) / slab.length;
            const inside = entry.fills.some((el) => {
              const m = el.getCTM(); const rootM = svg.getCTM();
              if (!m || !rootM) return false;
              const local = new DOMPoint((sx - e) / a, (sy - f) / a).matrixTransform(rootM.inverse().multiply(m).inverse());
              return el.isPointInFill(local);
            });
            if (inside) extra.push([r(sx), r(sy)]);
          }
        }
        // Merge pass: a point well inside each of the node's largest filled shapes on this side, so a label can
        // use whichever part of the structure is visible (the viewer tests the anchor against what is drawn on top).
        const interior: number[][] = [];
        const big = entry.fills
          .map((el) => {
            const bb = el.getBBox();
            const m = el.getCTM(); const rootM = svg.getCTM();
            const toSvgEl = m && rootM ? rootM.inverse().multiply(m) : new DOMMatrix();
            const c = new DOMPoint(bb.x + bb.width / 2, bb.y + bb.height / 2).matrixTransform(toSvgEl);
            const cxF = a * c.x + e;
            return { el, bb, toSvgEl, area: bb.width * bb.height, side: sideOf(cxF) };
          })
          .filter((b) => (side === "mid" ? true : side === "right" ? b.side !== "left" : b.side !== "right"))
          .sort((p, q) => q.area - p.area)
          .slice(0, 4);
        for (const b of big) {
          let best: number[] | null = null;
          let bestScore = -1;
          const N = 9;
          const inside: number[][] = [];
          for (let i = 0; i < N; i++)
            for (let j = 0; j < N; j++) {
              const px = b.bb.x + (b.bb.width * (i + 0.5)) / N, py = b.bb.y + (b.bb.height * (j + 0.5)) / N;
              if (b.el.isPointInFill(new DOMPoint(px, py))) inside.push([px, py]);
            }
          if (!inside.length) continue;
          // The inside grid point with the most inside neighbours (away from the rim), nearest the box centre on ties.
          const step = Math.max(b.bb.width, b.bb.height) / N;
          for (const [px, py] of inside) {
            const nb = inside.filter(([qx, qy]) => Math.hypot(qx - px, qy - py) <= step * 1.5).length;
            const score = nb * 1000 - Math.hypot(px - (b.bb.x + b.bb.width / 2), py - (b.bb.y + b.bb.height / 2));
            if (score > bestScore) { bestScore = score; best = [px, py]; }
          }
          if (!best) continue;
          const q = new DOMPoint(best[0], best[1]).matrixTransform(b.toSvgEl);
          interior.push([r(a * q.x + e), r(a * q.y + f)]);
        }
        sides[side] = { box: [r(x0), r(y0), r(x1 - x0), r(y1 - y0)], anchor: anchor.map(r), anchors: [anchor.map(r), ...extra, ...interior], points: pts.length };
      }
      measured.push({ node, sides, elements: entry.elements, segments: entry.segments, dBytes: entry.dBytes });
    }

    let unmatchedElements = 0, unmatchedSegments = 0;
    for (const el of Array.from(svg.querySelectorAll("[data-role='unmatched'] :is(path, line, polyline, polygon, circle, ellipse, rect)"))) {
      unmatchedElements++;
      unmatchedSegments += ((el.getAttribute("d") ?? "").match(/[MLHVCSQTAZmlhvcsqtaz]/g) ?? []).length || 1;
    }
    svg.removeAttribute("width");
    svg.removeAttribute("height");
    svg.removeAttribute("aria-labelledby");
    svg.removeAttribute("role");
    const viewBox = (svg.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
    return { text: svg.outerHTML, measured, viewBox, unmatchedElements, unmatchedSegments };
  }, job) as Promise<{ text: string; measured: Measured[]; viewBox: number[]; unmatchedElements: number; unmatchedSegments: number }>;
}

type FileEntry = {
  url: string;
  kind: "layer" | "region";
  system: string;
  view: "front" | "back";
  viewBox: number[];
  place: { matrix: number[] } | { rect: number[] };
  bytes: number;
  elements: number;
  segments: number;
  placeholder?: boolean;
  supersedes?: string[];
  crossfade?: number[];
  loadFrom?: number;
  note?: string;
  unmatchedElements?: number;
  unmatchedSegments?: number;
};

const files: Record<string, FileEntry> = {};

// ---- The F13 atlas (FORMAT.md, "Registering F13 figures") is read first: the systems it replaces
// (body, skeleton, muscles) are drawn from it alone, so nothing of v1's other pose shows for them.
const f13Dir = process.env.F13_ATLAS ?? join(process.env.ATLAS_WORK ?? ".", "f13/atlas2");
const f13ManifestPath = join(f13Dir, "manifest.json");
const f13Doc = existsSync(f13ManifestPath)
  ? (JSON.parse(readFileSync(f13ManifestPath, "utf8")) as { frame?: number[]; replaces?: string[]; groups?: { id: string; parent: string; level: "group"; en: string; de: string }[]; sources?: string[]; passRule?: string })
  : null;
const replaces = new Set(f13Doc?.replaces ?? []);
if (replaces.size) {
  // v1 nodes of a replaced system go, except the system roots and the v1 groups new parts hang under.
  for (let i = tree.length - 1; i >= 0; i--) {
    const n = tree[i];
    let root = n;
    while (root.parent) root = tree.find((x) => x.id === root.parent) ?? root;
    if (replaces.has(root.id) && n.level !== "system" && n.level !== "group" && n.level !== "body") tree.splice(i, 1);
  }
  for (const g of f13Doc?.groups ?? []) tree.push({ id: g.id, parent: g.parent, level: "group", en: g.en, de: g.de });
}
type Appearance = { box: number[]; anchors: { x: number; y: number; side: string; file?: string; unchecked?: boolean }[]; geometry: string[] };
const appearances = new Map<string, { front?: Appearance; back?: Appearance }>();

/** Whether a node's box and anchors so far come from fallback files only (v1, placeholder). */
const fromFallback = new Map<string, boolean>();

function record(fileId: string, view: "front" | "back", measured: Measured[], fallback: boolean, unchecked: Set<string> = new Set()) {
  for (const m of measured) {
    const views = appearances.get(m.node) ?? {};
    appearances.set(m.node, views);
    const prev = views[view];
    const key = `${m.node}|${view}`;
    const sides = Object.entries(m.sides);
    const boxes = sides.map(([, s]) => s.box);
    // Merge pass: every anchor names its file, so the viewer uses only anchors of files it draws.
    const anchors = sides.flatMap(([side, s]) =>
      (s.anchors ?? [s.anchor]).map((p) => ({ x: p[0], y: p[1], side, file: fileId, ...(unchecked.has(m.node) ? { unchecked: true } : {}) })),
    );
    // A real drawing's box and anchors replace a fallback's; otherwise the first file gives the anchors.
    const replace = !prev || (fromFallback.get(key) && !fallback);
    const merge = prev && !replace && !(fallback && !fromFallback.get(key));
    views[view] = {
      box: replace ? union(boxes) : merge ? union([prev.box, ...boxes]) : prev.box,
      anchors: replace ? anchors : merge ? [...prev.anchors, ...anchors] : prev.anchors,
      geometry: [...(prev?.geometry ?? []), fileId],
    };
    if (replace) fromFallback.set(key, fallback);
    const sb = sides.map(([side, s]) => ({ side, box: s.box }));
    sideBoxes.set(key, replace ? sb : merge ? [...(sideBoxes.get(key) ?? []), ...sb] : (sideBoxes.get(key) ?? []));
  }
}
const sideBoxes = new Map<string, { side: string; box: number[] }[]>();

function union(boxes: number[][]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y, w, h] of boxes) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + w); y1 = Math.max(y1, y + h);
  }
  const r = (v: number) => Math.round(v * 100) / 100;
  return [r(x0), r(y0), r(x1 - x0), r(y1 - y0)];
}

for (const layer of layerFiles) {
  if (replaces.has(layer.system)) continue;
  const stale = replaces.size > 0 && layer.system !== "body";
  const svg = readFileSync(join(root, "src-svg", layer.source), "utf8");
  const result = await processSvg({
    svg,
    view: layer.view,
    parts: layer.parts,
    fill: layer.fill ?? {},
    stroke: layer.stroke ?? {},
    place: { a: 1 / layer.scale, e: 0, f: 0 },
    keepBodyOnly: layer.system === "body",
  });
  const path = join(out, "files", `${layer.id}.svg`);
  writeFileSync(path, result.text);
  files[layer.id] = {
    url: `atlas/files/${layer.id}.svg`,
    kind: "layer",
    system: layer.system,
    view: layer.view,
    viewBox: result.viewBox,
    place: { matrix: [1 / layer.scale, 0, 0, 1 / layer.scale, 0, 0].map((v) => Math.round(v * 1e6) / 1e6) },
    bytes: statSync(path).size,
    elements: result.measured.reduce((s, m) => s + m.elements, 0),
    segments: result.measured.reduce((s, m) => s + m.segments, 0),
    source: "v1",
    fallback: layer.system !== "body",
    ...(stale ? { stale: true, note: "Old drawing (v1), on a different pose: not aligned with the body." } : {}),
  };
  record(layer.id, layer.view, result.measured, layer.system !== "body");
  console.log(layer.id, files[layer.id].bytes, "bytes", files[layer.id].elements, "elements");
}

for (const region of regionFiles as RegionFile[]) {
  if (replaces.has(region.system)) continue;
  const src = join(root, "atlas-src/regions", region.source);
  if (!existsSync(src)) continue;
  const svg = readFileSync(src, "utf8");
  const vb = (svg.match(/viewBox="([^"]+)"/)?.[1] ?? "").split(/[\s,]+/).map(Number);
  const [rx, ry, rw, rh] = region.rect;
  const a = rw / vb[2];
  if (Math.abs(rh / vb[3] - a) > a * 0.01) throw new Error(`${region.id}: rect and viewBox aspect differ`);
  const result = await processSvg({
    svg,
    view: region.view,
    parts: null,
    fill: {},
    stroke: {},
    place: { a, e: rx - vb[0] * a, f: ry - vb[1] * a },
    keepBodyOnly: false,
  });
  const path = join(out, "files", `${region.id}.svg`);
  writeFileSync(path, result.text);
  files[region.id] = {
    url: `atlas/files/${region.id}.svg`,
    kind: "region",
    system: region.system,
    view: region.view,
    viewBox: vb,
    place: { rect: region.rect },
    bytes: statSync(path).size,
    elements: result.measured.reduce((s, m) => s + m.elements, 0),
    segments: result.measured.reduce((s, m) => s + m.segments, 0),
    placeholder: region.placeholder,
    source: "placeholder",
    fallback: true,
    region: region.region,
    supersedes: region.supersedes,
    crossfade: region.crossfade,
    loadFrom: region.loadFrom,
    note: region.note,
  };
  record(region.id, region.view, result.measured, true);
  console.log(region.id, files[region.id].bytes, "bytes", files[region.id].elements, "elements");
}

// ---- F13 atlas folder (FORMAT.md, "Registering F13 figures") -------------------------
type F13Part = { id: string; name: string; nameDe?: string; parent?: string; fma?: string | null; level?: "part" | "sub-part"; labelFrom?: number | null; unchecked?: boolean };
type F13Figure = {
  id: string;
  file: string;
  level: "system" | "part" | "detail";
  system?: string;
  region?: string;
  view: "front" | "back";
  rect?: number[];
  matrix?: number[];
  parent?: string;
  parts: F13Part[];
  supersedes?: string[];
  crossfade?: number[];
  loadFrom?: number;
  note?: string;
  checked?: boolean;
  tile?: string;
  mirrored?: boolean;
  kind?: string;
};
const extraNodes: TreeNode[] = [];

/** Parent in our tree for a side-specific F13 part id ("right-scaphoid" -> "carpals"). */
function parentFor(id: string, system: string): string {
  const base = id.replace(/^(right|left)-/, "");
  if (tree.some((n) => n.id === base)) return base;
  const rules: [RegExp, string][] = [
    [/^(scaphoid|lunate|triquetral|pisiform|trapezium|trapezoid|capitate|hamate)$/, "carpals"],
    [/metacarpal/, "metacarpals"],
    [/phalanx-of-(thumb|.*finger)/, "phalanges-of-hand"],
    [/^(vastus-|rectus-femoris)/, "quadriceps"],
    [/(biceps-femoris|semimembranosus|semitendinosus)/, "hamstrings"],
    [/gastrocnemius/, "gastrocnemius"],
  ];
  for (const [re, parent] of rules) if (re.test(base)) return parent;
  return system === "muscles" ? "lower-limb-muscles" : "lower-limb-bones";
}

/** The sidecar JSONs F13 writes next to each SVG, read as figures while there is no manifest.json. */
function figuresFromSidecars(dir: string): F13Figure[] {
  type Sidecar = {
    id: string; region: string; view: "front" | "back"; level: number; layer: string; style: string;
    pass: boolean; pass_except_slivers?: boolean; counts: Record<string, number>;
    place: { matrix: number[]; rect: number[] };
    edge_error?: { fitted?: { p95: number } };
    per_structure: { id: string; name: string; fma?: string; status: string }[];
  };
  const all = readdirSync(dir)
    .filter((f) => f.endsWith(".json") && f !== "manifest.json" && existsSync(join(dir, f.replace(/\.json$/, ".svg"))))
    .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as Sidecar)
    // Whole-body figures would replace the v1 layers and their part ids; not yet (see REPORT.md).
    .filter((c) => c.region !== "whole-body" && (c.pass || c.pass_except_slivers));
  // One figure per region, view and layer: flat fills over lines (they hit-test as areas), then more exact parts.
  const best = new Map<string, Sidecar>();
  for (const c of all) {
    const key = `${c.region}|${c.view}|${c.layer}`;
    const prev = best.get(key);
    const score = (x: Sidecar) => (x.style === "flat" ? 1000 : 0) + (x.counts.exact ?? 0);
    if (!prev || score(c) > score(prev)) best.set(key, c);
  }
  return [...best.values()].map((c) => {
    const system = c.layer.includes("muscle") ? "muscles" : "skeleton";
    const parts = c.per_structure
      .filter((p) => p.status !== "missing")
      .map((p) => ({ id: p.id, name: p.name, parent: parentFor(p.id, system), fma: p.fma?.replace(/^FMA:?/, "FMA:") }));
    // Only coarse parts of its own system fade to an outline (the knee muscle figure also draws the bones).
    const supersedes = [...new Set(parts.map((p) => p.parent))].filter((id) => tree.some((n) => n.id === id && n.level === "part") && rootOf(id) === system);
    return {
      id: c.id,
      file: `${c.id}.svg`,
      level: c.level >= 3 ? "detail" : c.level === 2 ? "part" : "system",
      system,
      region: c.region,
      view: c.view,
      matrix: c.place.matrix,
      parts,
      supersedes,
      note: `F13 from BodyParts3D renders; parts named from the reference; edge error p95 ${c.edge_error?.fitted?.p95 ?? "?"} units; ${c.pass ? "passed" : "passed except slivers"}.`,
    } satisfies F13Figure;
  });
}

const f13Manifest = f13ManifestPath;
const f13Figures: F13Figure[] | null = existsSync(f13Manifest)
  ? (JSON.parse(readFileSync(f13Manifest, "utf8")) as { frame?: number[]; figures: F13Figure[] }).figures
  : existsSync(f13Dir)
    ? figuresFromSidecars(f13Dir)
    : null;
if (f13Figures) {
  const f13 = existsSync(f13Manifest) ? (JSON.parse(readFileSync(f13Manifest, "utf8")) as { frame?: number[] }) : {};
  console.log("F13 atlas:", f13Dir, f13Figures.map((f) => f.id).join(", "));
  if (f13.frame && f13.frame.join() !== frame.join()) throw new Error(`F13 atlas frame ${f13.frame} is not ${frame}`);
  const known = new Set(tree.map((n) => n.id));
  for (const fig of f13Figures) {
    const svg = readFileSync(join(f13Dir, fig.file), "utf8");
    const vb = (svg.match(/viewBox="([^"]+)"/)?.[1] ?? "").split(/[\s,]+/).map(Number);
    let a: number, e: number, f: number;
    if (fig.matrix) {
      if (fig.matrix[1] || fig.matrix[2] || Math.abs(fig.matrix[0] - fig.matrix[3]) > 1e-6) throw new Error(`${fig.id}: only scale + translate is measured so far`);
      [a, , , , e, f] = fig.matrix;
    } else if (fig.rect) {
      if (Math.abs(fig.rect[2] / vb[2] - fig.rect[3] / vb[3]) > (fig.rect[2] / vb[2]) * 0.01) throw new Error(`${fig.id}: rect and viewBox aspect differ`);
      a = Math.min(fig.rect[2] / vb[2], fig.rect[3] / vb[3]);
      e = fig.rect[0] + (fig.rect[2] - vb[2] * a) / 2 - vb[0] * a;
      f = fig.rect[1] + (fig.rect[3] - vb[3] * a) / 2 - vb[1] * a;
    } else throw new Error(`${fig.id}: needs rect or matrix`);
    const system = fig.system ?? "skeleton";
    const result = await processSvg({ svg, view: fig.view, parts: null, fill: {}, stroke: {}, place: { a, e, f }, keepBodyOnly: false });
    const id = `f13-${fig.id}`;
    const path = join(out, "files", `${id}.svg`);
    writeFileSync(path, result.text);
    const detail = fig.level === "detail";
    files[id] = {
      url: `atlas/files/${id}.svg`,
      kind: detail ? "region" : "layer",
      system,
      view: fig.view,
      viewBox: vb,
      place: fig.matrix ? { matrix: fig.matrix } : { rect: fig.rect as number[] },
      bytes: statSync(path).size,
      elements: result.measured.reduce((s, m) => s + m.elements, 0),
      segments: result.measured.reduce((s, m) => s + m.segments, 0),
      unmatchedElements: result.unmatchedElements,
      unmatchedSegments: result.unmatchedSegments,
      source: "f13",
      checked: fig.checked ?? true,
      ...(fig.tile ? { tile: fig.tile } : {}),
      ...(fig.mirrored ? { mirrored: true } : {}),
      ...(detail
        ? {
            region: fig.region,
            supersedes: fig.supersedes ?? [],
            crossfade: fig.crossfade ?? [2.35, 2.7],
            loadFrom: fig.loadFrom ?? 2.1,
          }
        : {}),
      note: fig.note,
    };
    record(id, fig.view, result.measured, false, new Set(fig.parts.filter((p) => p.unchecked).map((p) => p.id)));
    for (const part of fig.parts) {
      const added = extraNodes.find((n) => n.id === part.id);
      if (added && fig.system && systemOfNew(added) !== fig.system) added.alsoIn = [...new Set([...(added.alsoIn ?? []), fig.system])];
      if (known.has(part.id)) continue;
      known.add(part.id);
      extraNodes.push({
        id: part.id,
        parent: part.parent ?? fig.parent ?? system,
        level: part.level ?? (detail ? "sub-part" : "part"),
        ...(part.labelFrom !== undefined ? { labelFrom: part.labelFrom } : {}),
        en: part.name,
        de: part.nameDe ?? part.name,
        ...(part.fma ? { fma: { id: part.fma, label: part.name, match: "exact" as const } } : {}),
        ...(tree.find((n) => n.id === (part.parent ?? fig.parent ?? system)) && rootOf(part.parent ?? fig.parent ?? system) !== system ? { alsoIn: [system] } : {}),
      });
    }
    console.log(id, files[id].bytes, "bytes", files[id].elements, "elements", fig.parts.length, "parts");
  }
}
tree.push(...extraNodes);
// Merge pass: groups (and system roots) of replaced systems with nothing under them go, so no empty chip or tree branch is left.
for (let changed = true; changed; ) {
  changed = false;
  for (let i = tree.length - 1; i >= 0; i--) {
    const n = tree[i];
    if (n.level !== "group" && n.level !== "system") continue;
    if (tree.some((c) => c.parent === n.id)) continue;
    if (n.level === "system" && Object.values(files).some((f) => f.system === n.id)) continue;
    tree.splice(i, 1);
    changed = true;
  }
}

function rootOf(id: string): string {
  let n = tree.find((x) => x.id === id);
  while (n?.parent) n = tree.find((x) => x.id === n?.parent);
  return n?.id ?? id;
}
function systemOfNew(n: TreeNode): string {
  return rootOf(n.parent ?? n.id);
}

await browser.close();

// Nodes: tree + measurements + zoom rules.
const byId = new Map(tree.map((n) => [n.id, n]));
const children = new Map<string, string[]>();
for (const n of tree) if (n.parent) children.set(n.parent, [...(children.get(n.parent) ?? []), n.id]);

const systemOf = (id: string): string => {
  let n = byId.get(id);
  while (n?.parent) n = byId.get(n.parent);
  return n?.id ?? id;
};

const r2 = (v: number) => Math.round(v * 100) / 100;

const nodes = tree.map((n) => {
  const views = appearances.get(n.id) ?? {};
  // Groups and systems without geometry of their own get the union of their descendants' boxes.
  const descend = (id: string): string[] => [id, ...(children.get(id) ?? []).flatMap(descend)];
  const box: Record<string, number[]> = {};
  for (const view of ["front", "back"] as const) {
    const boxes = descend(n.id).map((d) => appearances.get(d)?.[view]?.box).filter((b): b is number[] => !!b);
    if (boxes.length) box[view] = union(boxes);
  }
  const maxSide = (view: "front" | "back") => {
    const s = sideBoxes.get(`${n.id}|${view}`);
    if (!s?.length) return box[view] ? Math.max(box[view][2], box[view][3]) : 0;
    return Math.max(...s.map((x) => Math.max(x.box[2], x.box[3])));
  };
  const size = Math.max(maxSide("front"), maxSide("back"));

  let draw: (number | null)[] = [n.drawFrom ?? null, null];
  let label: (number | null)[] | null;
  let priority = n.priority ?? 0;
  if (n.level === "body") label = null;
  else if (n.level === "system") {
    label = [null, levels.part];
    priority ||= 100;
  } else if (n.level === "group") {
    label = null;
    priority ||= 80;
  } else if (n.level === "part") {
    label = [r2(Math.max(levels.part, Math.log2(56 / Math.max(size, 1)))), null];
    priority ||= Math.round(40 + Math.min(10, Math.log2(Math.max(size, 1))));
  } else {
    draw = [n.drawFrom ?? 2.35, null];
    label = [r2(Math.max(levels.detail, Math.log2(40 / Math.max(size, 1)))), null];
    priority ||= 60;
  }
  if (n.labelFrom === null) label = null;
  else if (n.labelFrom !== undefined) label = [n.labelFrom, n.labelTo ?? null];

  // A part's anchor for a view: where a label points. Systems borrow one of a representative part.
  const appearance: Record<string, unknown> = {};
  const represent: Record<string, Record<string, [string, string]>> = {
    skeleton: replaces.has("skeleton") ? { front: ["left-femur", "mid"], back: ["left-femur", "mid"] } : { front: ["femur", "right"] },
    muscles: replaces.has("muscles") ? { front: ["left-vastus-lateralis", "mid"], back: ["left-gastrocnemius", "mid"] } : { front: ["quadriceps", "left"], back: ["hamstrings", "left"] },
    organs: { front: ["liver", "mid"], back: ["liver", "mid"] },
    vessels: { front: ["aorta", "mid"] },
    nerves: { front: ["arm-nerves", "left"] },
  };
  if (n.level === "system") {
    for (const [view, [part, side]] of Object.entries(represent[n.id] ?? {})) {
      const a = appearances.get(part)?.[view as "front" | "back"];
      const anchor = a?.anchors.find((x) => x.side === side) ?? a?.anchors[0];
      if (a && anchor && box[view]) appearance[view] = { box: box[view], anchors: [anchor], geometry: views[view as "front" | "back"]?.geometry ?? [] };
    }
  }
  for (const view of ["front", "back"] as const) {
    const a = views[view];
    if (a) appearance[view] = { box: a.box, anchors: a.anchors, geometry: a.geometry };
    else if (box[view] && n.level !== "system") {
      const [x, y, w, h] = box[view];
      appearance[view] = { box: box[view], anchors: [{ x: r2(x + w / 2), y: r2(y + h / 2), side: "mid" }], geometry: [] };
    }
  }

  return {
    id: n.id,
    parent: n.parent,
    children: children.get(n.id) ?? [],
    level: n.level,
    system: systemOf(n.id),
    name: { en: n.en, de: n.de },
    ontology: n.fma ? { fma: n.fma.id, label: n.fma.label, match: n.fma.match, source: "EBI OLS exact label search, 28 Nov 2026" } : null,
    // A placeholder node stops being one once a real (non-placeholder) file draws it.
    placeholder:
      (n.placeholder ?? false) &&
      !Object.values(views).some((a) => a?.geometry.some((g) => files[g] && !files[g].placeholder)),
    alsoIn: n.alsoIn ?? [],
    zoom: { draw, label },
    priority,
    box,
    views: appearance,
  };
});

const missing = tree.filter((n) => (n.level === "part" || n.level === "sub-part") && !appearances.has(n.id) && !(children.get(n.id)?.length));
if (missing.length) console.warn("no geometry for", missing.map((n) => n.id).join(", "));

const manifest = {
  format: "tellmed-atlas-lod/0.1",
  generatedAt: new Date().toISOString(),
  frame,
  zoom: {
    unit: "log2 of CSS pixels per frame unit",
    levels: [
      { id: "system", from: null },
      { id: "part", from: levels.part },
      { id: "detail", from: levels.detail },
    ],
    fade: 0.2,
  },
  // Merge pass: only systems that have drawings; nerves have no source data (BodyParts3D has none outside the orbit).
  systems: ["skeleton", "muscles", "organs", "vessels", ...[...new Set(Object.values(files).map((f) => f.system))].filter((x) => x.startsWith("muscles-layer-")).sort(), "organs-deep"].filter((s) => Object.values(files).some((f) => f.system === s)),
  depthSystems: [...new Set(Object.values(files).map((f) => f.system))].filter((x) => x.startsWith("muscles-layer-") || x === "organs-deep").sort(),
  layers: (f13Doc as { layers?: Record<string, string> } | null)?.layers ?? {},
  // Unnamed (dashed) shapes of these systems are drawn only from this zoom: thin vessel pieces F13 did not trace as
  // their own shape would clutter the whole-body view.
  unmatchedFrom: { vessels: 2.35 },
  sources: f13Doc?.sources ?? [],
  passRule: f13Doc?.passRule ?? null,
  drawOrder: ["body", "muscles", "skeleton", "muscles-layer-1", "muscles-layer-2", "muscles-layer-3", "organs", "organs-deep", "vessels"],
  files,
  nodes,
};

writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 1));
// Files left from an earlier build (a removed figure) go to the trash, so they are not served.
const keep = new Set(Object.keys(files).map((id) => `${id}.svg`));
for (const name of readdirSync(join(out, "files"))) if (!keep.has(name)) execFileSync("trash", [join(out, "files", name)]);
console.log("nodes", nodes.length, "files", Object.keys(files).length);
