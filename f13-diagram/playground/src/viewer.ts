// The imperative viewer: one SVG for the body (a world transform), one screen-space
// SVG for labels, leader lines, pins and the placeholder frame. React only drives
// its settings; pan and zoom never re-render React.

import {
  type AtlasFile,
  type AtlasNode,
  type Box,
  type Manifest,
  placement,
  type View,
} from "./format.ts";
import { type Candidate, type Placed, placeLabels, type Rect } from "./labels.ts";

const NS = "http://www.w3.org/2000/svg";

export type Pin = { id: string; view: View; x: number; y: number };

/** A freehand line the patient drew: points 0 to 1 on the frame. */
export type Stroke = { id: string; view: View; points: [number, number][] };

/** How fine a level is, for "under the mark" (finer wins; others are not counted). */
const levelRank = new Map([
  ["sub-part", 4],
  ["part", 3],
  ["group", 2],
]);

export type Under = { id: string; share: number; unchecked?: boolean };

export type Lang = "en" | "de";

export type Insets = { top: number; right: number; bottom: number; left: number };

type LoadedFile = {
  id: string;
  entry: AtlasFile;
  g: SVGGElement;
  groups: { node: string; el: SVGGElement; last: string; unchecked: boolean }[];
  /** Unnamed (dashed) shapes, drawn from `manifest.unmatchedFrom[system]` when set. */
  unmatched: { el: SVGGElement; last: string }[];
  order: number;
  /** Merge pass: the file's parent shapes (a whole organ, a muscle with heads), painted under every other shape of the
   * system so the parts drawn from z 2.35 are never covered by their own union. Same transform as `g`. */
  gp?: SVGGElement;
};

type LabelEl = {
  g: SVGGElement;
  line: SVGLineElement;
  dot: SVGCircleElement;
  text: SVGTextElement;
  w: number;
  key: string;
};

export type Stats = {
  z: number;
  ratio: number;
  level: string;
  elements: number;
  labels: number;
  fps: number;
  regionVisible: boolean;
  loaded: string[];
};

const smooth = (a: number, b: number, z: number) => {
  if (z <= a) return 0;

  if (z >= b) return 1;
  const t = (z - a) / (b - a);

  return t * t * (3 - 2 * t);
};

export class Viewer {
  readonly manifest: Manifest;
  readonly nodes: Map<string, AtlasNode>;
  private host: HTMLElement;
  private stage: SVGSVGElement;
  private world: SVGGElement;
  private containers = new Map<string, SVGGElement>();
  private overlay: SVGSVGElement;
  private leaderLayer: SVGGElement;
  private labelLayer: SVGGElement;
  private pinLayer: SVGGElement;
  private regionLayer: SVGGElement;
  private files = new Map<string, LoadedFile>();
  private fileOrder = new Map<string, number>();
  /** Bumped whenever what can be hit-tested changes (files shown, groups shown or tappable); clears the label visibility cache. */
  private drawVersion = 0;
  private visVersion = -1;
  private visCache = new Map<string, boolean>();
  private loading = new Map<string, Promise<void>>();
  private labelEls = new Map<string, LabelEl>();
  private pinEls = new Map<string, SVGGElement>();
  private regionTags = new Map<string, SVGGElement>();
  // SAFETY: a fresh canvas always has a 2d context; it measures label text only.
  private measure = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
  private widths = new Map<string, number>();
  private prevPlaced = new Set<string>();

  view: View = "front";
  systems = new Set<string>(["skeleton"]);
  lang: Lang = "en";
  selected: string | null = null;
  pins: Pin[] = [];
  strokes: Stroke[] = [];
  private strokeEls = new Map<string, SVGPolylineElement>();
  insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

  k = 1;
  tx = 0;
  ty = 0;
  private width = 0;
  private height = 0;
  private scheduled = false;
  private lodDirty = true;
  private lastLodZ = Number.NaN;
  private frameTimes: number[] = [];
  private lastFrame = 0;
  private anim: { from: number[]; to: number[]; start: number; ms: number } | null = null;
  private lastStats = 0;
  placedLabels: Placed[] = [];
  regionVisible = false;

  onSelect: (id: string | null) => void = () => {};
  onStats: (stats: Stats) => void = () => {};
  onRegion: (visible: boolean) => void = () => {};
  onMark: (id: string) => void = () => {};

  constructor(host: HTMLElement, manifest: Manifest) {
    this.host = host;
    this.manifest = manifest;
    this.nodes = new Map(manifest.nodes.map((n) => [n.id, n]));
    Object.keys(manifest.files).forEach((id, i) => this.fileOrder.set(id, i));

    this.stage = document.createElementNS(NS, "svg");
    this.stage.setAttribute("class", "stage");
    this.world = document.createElementNS(NS, "g");
    this.stage.append(this.world);

    for (const system of [...manifest.drawOrder, "regions"]) {
      const g = document.createElementNS(NS, "g");
      g.setAttribute("data-system", system);
      this.world.append(g);
      this.containers.set(system, g);
    }

    this.overlay = document.createElementNS(NS, "svg");
    this.overlay.setAttribute("class", "overlay");
    this.regionLayer = document.createElementNS(NS, "g");
    this.leaderLayer = document.createElementNS(NS, "g");
    this.pinLayer = document.createElementNS(NS, "g");
    this.labelLayer = document.createElementNS(NS, "g");
    this.overlay.append(this.regionLayer, this.leaderLayer, this.pinLayer, this.labelLayer);
    host.append(this.stage, this.overlay);

    this.measure.font = '500 12px "Inter", system-ui, sans-serif';
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    this.bindGestures();
    this.fit(false);
    this.syncFiles();
  }

  // ---- zoom maths -------------------------------------------------------

  get z() {
    return Math.log2(this.k);
  }

  private safe() {
    const { top, right, bottom, left } = this.insets;

    return {
      x: left,
      y: top,
      w: Math.max(50, this.width - left - right),
      h: Math.max(50, this.height - top - bottom),
    };
  }

  fitK() {
    const [, , fw, fh] = this.manifest.frame;
    const s = this.safe();

    return Math.min(s.w / (fw + 16), s.h / (fh + 16));
  }

  private limits() {
    return { min: this.fitK() * 0.75, max: 2 ** 6 };
  }

  /** Target transform that frames a box (frame units) in the safe area. */
  frameBox(box: Box, pad = 28) {
    const s = this.safe();
    const k = Math.min((s.w - pad * 2) / box[2], (s.h - pad * 2) / box[3]);
    const kk = Math.min(Math.max(k, this.limits().min), this.limits().max);

    return [
      kk,
      s.x + s.w / 2 - (box[0] + box[2] / 2) * kk,
      s.y + s.h / 2 - (box[1] + box[3] / 2) * kk,
    ];
  }

  fit(animate = true) {
    const [x, y, w, h] = this.manifest.frame;
    const [k, tx, ty] = this.frameBox([x, y, w, h], 8);
    this.go([k, tx, ty], animate);
  }

  zoomToNode(id: string) {
    const box = this.nodes.get(id)?.box[this.view];

    if (box) this.go(this.frameBox(box), true);
  }

  zoomBy(factor: number, cx?: number, cy?: number) {
    const s = this.safe();
    const x = cx ?? s.x + s.w / 2;
    const y = cy ?? s.y + s.h / 2;
    const { min, max } = this.limits();
    const k = Math.min(max, Math.max(min, this.k * factor));
    const fx = (x - this.tx) / this.k;
    const fy = (y - this.ty) / this.k;
    this.set(k, x - fx * k, y - fy * k);
  }

  go(target: number[], animate: boolean) {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!animate || reduce) {
      this.anim = null;
      this.set(target[0], target[1], target[2]);

      return;
    }

    this.anim = { from: [this.k, this.tx, this.ty], to: target, start: performance.now(), ms: 420 };
    this.invalidate();
  }

  private lastSet = 0;
  private culled = new Set<string>();

  private cull() {
    const zoomed = this.isZoomedIn();

    for (const f of this.files.values()) {
      if (f.entry.kind !== "layer" || f.entry.system === "body") continue;
      const off = zoomed && !this.boxNearScreen(placedRect(f.entry));

      if (off === this.culled.has(f.id)) continue;

      if (off) this.culled.add(f.id);
      else this.culled.delete(f.id);
      f.g.style.visibility = off ? "hidden" : "";

      if (f.gp) f.gp.style.visibility = off ? "hidden" : "";
    }
  }

  set(k: number, tx: number, ty: number) {
    this.lastSet = performance.now();
    const { min, max } = this.limits();
    this.k = Math.min(max, Math.max(min, k));
    // Keep the middle of the safe area over the body (with a margin).
    const s = this.safe();
    const [fx, fy, fw, fh] = this.manifest.frame;
    const m = 30;
    const cx = (s.x + s.w / 2 - tx) / this.k;
    const cy = (s.y + s.h / 2 - ty) / this.k;
    const ccx = Math.min(fx + fw + m, Math.max(fx - m, cx));
    const ccy = Math.min(fy + fh + m, Math.max(fy - m, cy));
    this.tx = s.x + s.w / 2 - ccx * this.k;
    this.ty = s.y + s.h / 2 - ccy * this.k;
    this.invalidate();
  }

  private resize() {
    const r = this.host.getBoundingClientRect();
    const first = this.width === 0;
    this.width = r.width;
    this.height = r.height;
    this.overlay.setAttribute("viewBox", `0 0 ${r.width} ${r.height}`);

    if (first) this.fit(false);
    this.lodDirty = true;
    this.invalidate();
  }

  /** Set once the user has moved the picture; until then a change of insets refits it. */
  userMoved = false;

  setInsets(insets: Insets) {
    const same = (["top", "right", "bottom", "left"] as const).every(
      (k) => insets[k] === this.insets[k],
    );

    this.insets = insets;

    if (!same && !this.userMoved) this.fit(false);
    this.invalidate();
  }

  isZoomedIn() {
    return this.k > this.fitK() * 1.05;
  }

  // ---- settings -----------------------------------------------------------

  setView(view: View) {
    if (view === this.view) return;
    this.view = view;
    this.selected = null;
    this.onSelect(null);
    this.syncFiles();
    this.fit(false);
  }

  setSystems(systems: Set<string>) {
    this.systems = new Set(systems);
    this.syncFiles();
  }

  setLang(lang: Lang) {
    this.lang = lang;

    for (const el of this.labelEls.values()) el.key = "";
    this.invalidate();
  }

  select(id: string | null) {
    this.selected = id;
    this.lodDirty = true;
    this.invalidate();
  }

  setPins(pins: Pin[]) {
    this.pins = pins;
    this.invalidate();
  }

  setStrokes(strokes: Stroke[]) {
    this.strokes = strokes;
    this.invalidate();
  }

  // ---- files ----------------------------------------------------------------

  /** A placeholder or v1 file steps aside when a real drawing covers the same region (or system) in this view. */
  private replaced(id: string, entry: AtlasFile) {
    if (!entry.fallback) return false;

    return Object.entries(this.manifest.files).some(
      ([other, e]) =>
        other !== id &&
        !e.fallback &&
        e.view === entry.view &&
        e.kind === entry.kind &&
        (entry.kind === "region" ? e.region === entry.region : e.system === entry.system),
    );
  }

  private fileWanted(id: string, entry: AtlasFile) {
    if (entry.view !== this.view) return false;

    if (this.replaced(id, entry)) return false;

    if (entry.system !== "body" && !this.systems.has(entry.system)) return false;

    if (entry.kind === "region") {
      if (this.z < (entry.loadFrom ?? 0)) return false;

      return this.boxNearScreen(placedRect(entry));
    }

    return true;
  }

  private boxNearScreen(box: Box) {
    const [x, y, w, h] = box;

    const x0 = x * this.k + this.tx,
      y0 = y * this.k + this.ty;

    const x1 = x0 + w * this.k,
      y1 = y0 + h * this.k;

    const mx = this.width * 0.5,
      my = this.height * 0.5;

    return x1 > -mx && x0 < this.width + mx && y1 > -my && y0 < this.height + my;
  }

  private syncFiles() {
    for (const [id, entry] of Object.entries(this.manifest.files)) {
      if (entry.kind === "region") continue;
      const wanted = this.fileWanted(id, entry);
      const loaded = this.files.get(id);

      if (loaded) {
        const d = wanted ? "" : "none";

        if (loaded.g.style.display !== d) this.drawVersion++;
        loaded.g.style.display = d;

        if (loaded.gp) loaded.gp.style.display = d;
      } else if (wanted) void this.load(id, entry);
    }

    this.syncRegionsOnly();
    this.lodDirty = true;
    this.invalidate();
  }

  private load(id: string, entry: AtlasFile): Promise<void> {
    const known = this.loading.get(id);

    if (known) return known;
    const p = this.fetchFile(id, entry);
    this.loading.set(id, p);

    return p;
  }

  private async fetchFile(id: string, entry: AtlasFile) {
    // Manifest URLs are relative to the playground, wherever the page itself was opened.
    const text = await (await fetch(`${import.meta.env.BASE_URL}${entry.url}`)).text();
    const doc = new DOMParser().parseFromString(text, "image/svg+xml");
    const g = document.createElementNS(NS, "g");
    g.setAttribute("data-file", id);
    g.setAttribute("data-source", entry.source ?? "");

    if (entry.checked === false) g.setAttribute("data-unchecked", "");
    g.setAttribute("transform", `matrix(${placement(entry).join(" ")})`);

    // Vessel outlines in frame units (see styles.css): 0.035 frame units in this file's own units.
    if (entry.system === "vessels")
      g.style.setProperty("--sw", String(0.035 / placement(entry)[0]));

    for (const child of Array.from(doc.documentElement.children)) {
      if (child.tagName === "title" || child.tagName === "desc") continue;
      g.append(document.importNode(child, true));
    }

    const groups = Array.from(g.querySelectorAll<SVGGElement>("[data-node]")).map((el) => ({
      node: el.getAttribute("data-node") ?? "",
      el,
      last: "",
      unchecked: el.hasAttribute("data-unchecked"),
    }));

    const unmatched = Array.from(g.querySelectorAll<SVGGElement>('[data-role="unmatched"]')).map(
      (el) => ({ el, last: "" }),
    );

    // Merge pass: paint in manifest order (finer drawings are listed later and paint on top), not in fetch order.
    const order = this.fileOrder.get(id) ?? 0;
    g.setAttribute("data-order", String(order));

    const container =
      this.containers.get(entry.kind === "region" ? "regions" : entry.system) ?? this.world;

    let gp: SVGGElement | undefined;
    const parents = entry.kind === "layer" ? groups.filter((x) => this.isParent(x.node)) : [];

    if (parents.length) {
      // SAFETY: a shallow clone of an SVG <g> is an SVG <g>.
      gp = g.cloneNode(false) as SVGGElement;
      gp.setAttribute("data-parents", "");

      for (const x of parents) gp.append(x.el);
      const under = this.parentContainer(container);

      const afterP = Array.from(under.children).find(
        (c) => Number(c.getAttribute("data-order")) > order,
      );

      under.insertBefore(gp, afterP ?? null);
    }

    this.files.set(id, { id, entry, g, groups, unmatched, order, gp });

    const after = Array.from(container.children).find(
      (c) =>
        c.getAttribute("data-parents-of") === null && Number(c.getAttribute("data-order")) > order,
    );

    container.insertBefore(g, after ?? null);
    this.drawVersion++;
    this.syncFiles();
  }

  /** A part with sub-parts (a union of its parts). */
  private isParent(id: string) {
    const n = this.nodes.get(id);

    return (
      !!n && n.level === "part" && n.children.some((c) => this.nodes.get(c)?.level === "sub-part")
    );
  }

  /** The first child of a system container: its parents layer. */
  private parentContainer(container: SVGGElement): SVGGElement {
    // SAFETY: a layer container holds only the <g> groups this class appends.
    let first = container.firstElementChild as SVGGElement | null;

    if (!first || first.getAttribute("data-parents-of") === null) {
      first = document.createElementNS(NS, "g");
      first.setAttribute("data-parents-of", container.getAttribute("data-system") ?? "");
      container.prepend(first);
    }

    return first;
  }

  /** The node has a drawing in this view that is not replaced by a better one (or needs none: a group). */
  available(id: string) {
    const a = this.nodes.get(id)?.views[this.view];

    if (!a) return false;

    if (!a.geometry.length) return true;

    return a.geometry.some((g) => {
      const e = this.manifest.files[g];

      return !!e && this.systems.has(e.system) && !this.replaced(g, e); // a switched-off system's drawing does not count
    });
  }

  loadedFiles() {
    return [...this.files.keys()];
  }

  // ---- level of detail ------------------------------------------------------

  private fileVisible(f: LoadedFile) {
    return f.g.style.display !== "none";
  }

  /** A region's rectangle overlaps the screen. */
  private regionOnScreen(f: LoadedFile) {
    const [x, y, w, h] = placedRect(f.entry);
    const s = this.safe();

    const x0 = x * this.k + this.tx,
      y0 = y * this.k + this.ty;

    return x0 < s.x + s.w && x0 + w * this.k > s.x && y0 < s.y + s.h && y0 + h * this.k > s.y;
  }

  private onScreenKey = "";

  private regionFade(f: LoadedFile) {
    if (!this.regionOnScreen(f)) return 0;
    const [a, b] = f.entry.crossfade ?? [0, 0];

    return smooth(a, b, this.z);
  }

  private drawFade(node: AtlasNode | undefined) {
    if (!node) return 1;
    const fade = this.manifest.zoom.fade;
    const [from, to] = node.zoom.draw;
    let o = 1;

    if (from !== null) o *= smooth(from - fade / 2, from + fade / 2, this.z);

    if (to !== null) o *= 1 - smooth(to - fade / 2, to + fade / 2, this.z);

    return o;
  }

  private inSelection(id: string) {
    if (!this.selected) return true;
    let n: AtlasNode | undefined = this.nodes.get(id);

    while (n) {
      if (n.id === this.selected) return true;
      n = n.parent ? this.nodes.get(n.parent) : undefined;
    }

    return false;
  }

  /** Opacity of a node's coarse geometry: superseded nodes fade to an outline as a region fades in. */
  private supersede = new Map<string, number>();

  private updateLod() {
    this.supersede.clear();
    let regionVisible = false;

    for (const f of this.files.values()) {
      if (f.entry.kind !== "region") continue;
      const t = this.fileVisible(f) ? this.regionFade(f) : 0;
      f.g.style.opacity = t.toFixed(3);
      const vis = t < 0.01 ? "hidden" : "";

      if (f.g.style.visibility !== vis) this.drawVersion++;
      f.g.style.visibility = vis;

      if (t > 0.01 && f.entry.placeholder) regionVisible = true;

      if (t > 0)
        for (const id of f.entry.supersedes ?? [])
          this.supersede.set(id, Math.max(this.supersede.get(id) ?? 0, t));
    }

    let elements = 0;

    for (const f of this.files.values()) {
      if (!this.fileVisible(f)) continue;
      const region = f.entry.kind === "region";

      for (const group of f.groups) {
        const node = this.nodes.get(group.node);
        let o = this.drawFade(node);
        let fill = 1;
        const s = region ? 0 : (this.supersede.get(group.node) ?? 0);

        if (s > 0) {
          fill = 1 - s;
          o *= 1 - 0.7 * s;
        }

        const sel = this.selected !== null && this.inSelection(group.node);
        // Taps follow the zoom fade, not the dimming: a dimmed part can still be tapped to select it.
        const tappable = o >= 0.3 && s <= 0.5;

        if (this.selected && !sel && group.node !== "body") o *= 0.22;
        const key = `${o.toFixed(2)}|${fill.toFixed(2)}|${sel ? 1 : 0}|${tappable ? 1 : 0}`;

        if (key !== group.last) {
          const was = group.last.split("|");

          if (
            was[3] !== (tappable ? "1" : "0") ||
            (was[0] === undefined ? true : Number(was[0]) < 0.01) !== o < 0.01
          )
            this.drawVersion++;
          group.last = key;
          group.el.style.opacity = o.toFixed(2);
          group.el.style.fillOpacity = fill.toFixed(2);
          group.el.style.display = o < 0.01 ? "none" : "";
          group.el.style.pointerEvents = tappable ? "" : "none";
          group.el.classList.toggle("sel", sel && this.selected !== null);
        }

        if (o >= 0.01) elements += group.el.childElementCount;
      }

      const from = this.manifest.unmatchedFrom?.[f.entry.system];

      for (const u of f.unmatched) {
        let o = 1;

        if (from !== undefined) {
          const fade = this.manifest.zoom.fade;
          o = smooth(from - fade / 2, from + fade / 2, this.z);
        }

        if (this.selected) o *= 0.22;
        const key = o.toFixed(2);

        if (key !== u.last) {
          if ((u.last === "" ? true : Number(u.last) < 0.01) !== o < 0.01) this.drawVersion++;
          u.last = key;
          u.el.style.opacity = key;
          u.el.style.display = o < 0.01 ? "none" : "";
        }

        if (o >= 0.01) elements += u.el.childElementCount;
      }
    }

    this.drawnElements = elements;

    if (regionVisible !== this.regionVisible) {
      this.regionVisible = regionVisible;
      this.onRegion(regionVisible);
    }
  }

  private drawnElements = 0;

  levelName() {
    const z = this.z;
    let name = "system";

    for (const l of this.manifest.zoom.levels) if (l.from === null || z >= l.from) name = l.id;

    return name;
  }

  // ---- frame ------------------------------------------------------------------

  invalidate() {
    if (this.scheduled) return;
    this.scheduled = true;
    requestAnimationFrame((t) => this.frame(t));
  }

  /** JS time spent in the last frames (ms), for the benchmark. */
  jsTimes: number[] = [];

  private frame(now: number) {
    const t0 = performance.now();

    try {
      this.frameInner(now);
    } finally {
      this.jsTimes.push(performance.now() - t0);

      if (this.jsTimes.length > 2000) this.jsTimes.shift();
    }
  }

  private frameInner(now: number) {
    this.scheduled = false;

    if (this.lastFrame) {
      this.frameTimes.push(now - this.lastFrame);

      if (this.frameTimes.length > 600) this.frameTimes.shift();
    }

    this.lastFrame = now;

    if (this.anim) {
      const t = Math.min(1, (now - this.anim.start) / this.anim.ms);
      const e = 1 - (1 - t) ** 3;

      const lk =
        Math.log(this.anim.from[0]) + (Math.log(this.anim.to[0]) - Math.log(this.anim.from[0])) * e;

      const k = Math.exp(lk);
      // Interpolate the frame point at the centre of the screen, so the zoom path looks straight.
      const s = this.safe();
      const c = [s.x + s.w / 2, s.y + s.h / 2];

      const f0 = [
        (c[0] - this.anim.from[1]) / this.anim.from[0],
        (c[1] - this.anim.from[2]) / this.anim.from[0],
      ];

      const f1 = [
        (c[0] - this.anim.to[1]) / this.anim.to[0],
        (c[1] - this.anim.to[2]) / this.anim.to[0],
      ];

      const fx = f0[0] + (f1[0] - f0[0]) * e;
      const fy = f0[1] + (f1[1] - f0[1]) * e;
      this.k = k;
      this.tx = c[0] - fx * k;
      this.ty = c[1] - fy * k;

      if (t >= 1) this.anim = null;
    }

    this.world.setAttribute("transform", `matrix(${this.k} 0 0 ${this.k} ${this.tx} ${this.ty})`);
    // Merge pass: zoomed in, layer files whose drawing lies more than half a screen off the edge are not painted
    // (visibility, so they stay measurable and hit tests are unchanged on screen).
    this.cull();

    // Panning a region on or off the screen changes what is drawn too.
    let key = "";

    for (const f of this.files.values())
      if (f.entry.kind === "region") key += this.regionOnScreen(f) ? "1" : "0";

    if (key !== this.onScreenKey) {
      this.onScreenKey = key;
      this.lodDirty = true;
    }

    if (this.lodDirty || Math.abs(this.z - this.lastLodZ) > 0.004) {
      this.syncRegionsOnly();
      this.updateLod();
      this.lastLodZ = this.z;
      this.lodDirty = false;
    }

    const obstacles = this.drawRegionTags();
    const pinRects = this.drawPins();
    this.drawLabels([...obstacles, ...pinRects]);

    const idle = !this.anim && !this.pending;

    if (idle || now - this.lastStats > 250) {
      this.lastStats = now;
      this.onStats(this.stats());
    }

    if (this.anim || this.pending) this.invalidate();
    else this.lastFrame = 0;
  }

  /** Set while a gesture runs, so frame times are measured continuously. */
  pending = false;

  private syncRegionsOnly() {
    for (const [id, entry] of Object.entries(this.manifest.files)) {
      if (entry.kind !== "region") continue;
      const wanted = this.fileWanted(id, entry);
      const loaded = this.files.get(id);

      if (loaded) {
        const d =
          entry.view === this.view && this.systems.has(entry.system) && !this.replaced(id, entry)
            ? ""
            : "none";

        if (loaded.g.style.display !== d) this.drawVersion++;
        loaded.g.style.display = d;

        if (loaded.gp) loaded.gp.style.display = d;
      } else if (wanted) void this.load(id, entry);
    }
  }

  stats(): Stats {
    const t = [...this.frameTimes].slice(-60);
    const avg = t.length ? t.reduce((a, b) => a + b, 0) / t.length : 0;

    return {
      z: this.z,
      ratio: this.k / this.fitK(),
      level: this.levelName(),
      elements: this.drawnElements,
      labels: this.placedLabels.length,
      fps: avg ? 1000 / avg : 0,
      regionVisible: this.regionVisible,
      loaded: this.loadedFiles(),
    };
  }

  takeFrameTimes() {
    const t = this.frameTimes;
    this.frameTimes = [];

    return t;
  }

  // ---- overlay: region frames, pins, labels ------------------------------------

  private toScreen(x: number, y: number) {
    return [x * this.k + this.tx, y * this.k + this.ty];
  }

  private drawRegionTags(): Rect[] {
    const rects: Rect[] = [];
    // Merge pass: one frame per system, view and tile (a tile's set files share it), so frames and badges do not stack.
    const groups = new Map<string, { files: LoadedFile[]; unchecked: boolean }>();

    for (const f of this.files.values()) {
      const unchecked = f.entry.checked === false;

      if (!(f.entry.kind === "region" && f.entry.placeholder) && !unchecked) continue;

      const key =
        unchecked && f.entry.kind === "layer"
          ? `${f.entry.system}|${f.entry.view}|${f.entry.tile ?? f.id}`
          : f.id;

      const g = groups.get(key) ?? { files: [], unchecked };
      g.files.push(f);
      groups.set(key, g);
    }

    for (const [key, tag] of this.regionTags) if (!groups.has(key)) tag.style.display = "none";
    const badges: Rect[] = [];

    for (const [key, group] of groups) {
      const unchecked = group.unchecked;
      let tag = this.regionTags.get(key);

      if (!tag) {
        tag = document.createElementNS(NS, "g");
        tag.setAttribute("class", unchecked ? "region-tag unchecked-tag" : "region-tag");
        tag.setAttribute("data-unchecked-tag", key);
        tag.innerHTML = unchecked
          ? `<rect class="frame"/><rect class="badge" rx="9"/><text class="badge-text">${this.lang === "de" ? "UNGEPRÜFT" : "UNCHECKED"}</text>`
          : '<rect class="frame"/><rect class="badge" rx="9"/><text class="badge-text">PLACEHOLDER · rough sketch, not anatomy</text>';
        this.regionLayer.append(tag);
        this.regionTags.set(key, tag);
      }

      const shown = group.files.filter((f) => this.fileVisible(f));

      let x0 = Infinity,
        y0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity;

      for (const f of shown) {
        const [x, y, w, h] = placedRect(f.entry);
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x + w);
        y1 = Math.max(y1, y + h);
      }

      const [x, y, w, h] = [x0, y0, x1 - x0, y1 - y0];

      const onScreen = (() => {
        if (!shown.length) return false;
        const [ax, ay] = this.toScreen(x, y);

        return ax < this.width && ay < this.height && ax + w * this.k > 0 && ay + h * this.k > 0;
      })();

      const t = onScreen
        ? Math.max(...shown.map((f) => (f.entry.kind === "region" ? this.regionFade(f) : 1)))
        : 0;

      if (t < 0.05) {
        tag.style.display = "none";
        continue;
      }

      tag.style.display = "";
      tag.style.opacity = String(Math.min(1, t * 1.5));
      const [sx, sy] = this.toScreen(x, y);

      const sw = w * this.k,
        sh = h * this.k;

      // SAFETY: regionTag() builds every tag with a .frame rect and a .badge rect and text.
      const frame = tag.querySelector(".frame") as SVGRectElement;
      frame.setAttribute("x", String(sx));
      frame.setAttribute("y", String(sy));
      frame.setAttribute("width", String(sw));
      frame.setAttribute("height", String(sh));

      const bw = unchecked ? 84 : 262,
        bh = 18;

      const s = this.safe();
      const bx = Math.min(Math.max(sx, s.x + 4), s.x + s.w - bw - 4);
      const by = Math.min(Math.max(sy - bh - 4, s.y + 4), s.y + s.h - bh - 4);
      const box = { x: bx, y: by, w: bw, h: bh };

      // A badge is left out when small, zoomed out, or on top of another badge (its dashed frame still shows).
      const clash = badges.some(
        (b) =>
          b.x < box.x + box.w + 2 &&
          b.x + b.w + 2 > box.x &&
          b.y < box.y + box.h + 2 &&
          b.y + b.h + 2 > box.y,
      );

      const tiny = unchecked && (sw < 70 || this.z < 1 || clash);
      // SAFETY: as above, the tag has its .badge rect and .badge-text text.
      const badge = tag.querySelector(".badge") as SVGRectElement;
      // SAFETY: as above.
      const text = tag.querySelector(".badge-text") as SVGTextElement;

      badge.style.display = tiny ? "none" : "";
      text.style.display = tiny ? "none" : "";
      badge.setAttribute("x", String(bx));
      badge.setAttribute("y", String(by));
      badge.setAttribute("width", String(bw));
      badge.setAttribute("height", String(bh));
      text.setAttribute("x", String(bx + bw / 2));
      text.setAttribute("y", String(by + 12.5));

      if (!tiny) {
        rects.push(box);
        badges.push(box);
      }
    }

    return rects;
  }

  private drawPins(): Rect[] {
    const [fx, fy, fw, fh] = this.manifest.frame;
    const rects: Rect[] = [];

    for (const stroke of this.strokes) {
      let el = this.strokeEls.get(stroke.id);

      if (!el) {
        el = document.createElementNS(NS, "polyline");
        el.setAttribute("class", "mark-line");
        el.setAttribute("data-stroke", stroke.id);
        this.pinLayer.prepend(el);
        this.strokeEls.set(stroke.id, el);
      }

      if (stroke.view !== this.view) {
        el.style.display = "none";
        continue;
      }

      el.style.display = "";
      const pts = stroke.points.map(([x, y]) => this.toScreen(fx + x * fw, fy + y * fh));
      el.setAttribute("points", pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" "));

      // Each segment's box keeps labels off the line.
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1];
        const [x1, y1] = pts[i];
        rects.push({
          x: Math.min(x0, x1) - 4,
          y: Math.min(y0, y1) - 4,
          w: Math.abs(x1 - x0) + 8,
          h: Math.abs(y1 - y0) + 8,
        });
      }
    }

    for (const pin of this.pins) {
      let el = this.pinEls.get(pin.id);

      if (!el) {
        el = document.createElementNS(NS, "g");
        el.setAttribute("class", "pin");
        el.setAttribute("data-pin", pin.id);
        el.innerHTML = '<circle r="8.5" class="halo"/><circle r="6" class="dot"/>';
        this.pinLayer.append(el);
        this.pinEls.set(pin.id, el);
      }

      if (pin.view !== this.view) {
        el.style.display = "none";
        continue;
      }

      el.style.display = "";
      const [sx, sy] = this.toScreen(fx + pin.x * fw, fy + pin.y * fh);
      el.setAttribute("transform", `translate(${sx.toFixed(2)} ${sy.toFixed(2)})`);
      rects.push({ x: sx - 11, y: sy - 11, w: 22, h: 22 });
    }

    return rects;
  }

  private nodeShown(node: AtlasNode) {
    const a = node.views[this.view];

    if (!a) return false;
    const systems = [node.system, ...node.alsoIn];

    if (!systems.some((s) => this.systems.has(s))) return false;

    if (node.placeholder || a.geometry.length) {
      // drawn by a loaded, visible file
      const files = a.geometry
        .map((g) => this.files.get(g))
        .filter((f): f is LoadedFile => !!f && this.fileVisible(f));

      if (!files.length) return node.level === "system" && this.systems.has(node.system);

      if (files.every((f) => f.entry.kind === "region" && this.regionFade(f) < 0.5)) return false;
    }

    return this.drawFade(node) > 0.5;
  }

  private labelFade(node: AtlasNode) {
    const r = node.zoom.label;

    if (!r) return 0;
    const fade = this.manifest.zoom.fade;
    let o = 1;

    if (r[0] !== null) o *= smooth(r[0] - fade / 2, r[0] + fade / 2, this.z);

    if (r[1] !== null) o *= 1 - smooth(r[1] - fade / 2, r[1] + fade / 2, this.z);

    return o;
  }

  private textWidth(text: string, system: boolean) {
    const key = `${system ? "S" : ""}${text}`;
    let w = this.widths.get(key);

    if (w === undefined) {
      this.measure.font = system
        ? '600 13px "Inter", system-ui, sans-serif'
        : '500 12px "Inter", system-ui, sans-serif';
      w = this.measure.measureText(text).width;
      this.widths.set(key, w);
    }

    return w;
  }

  /** A file an anchor lies on is drawn now (loaded, shown, and for a region faded in). */
  private anchorFileShown(fileId: string) {
    const f = this.files.get(fileId);

    if (!f || !this.fileVisible(f)) return false;

    if (f.entry.kind === "region" && this.regionFade(f) < 0.5) return false;

    return true;
  }

  /**
   * Whether the topmost drawn structure at an anchor (screen point) is the node itself, one of its parts or one of its
   * ancestors. Unnamed shapes on top count as covering it; the body outline does not. Cached until what is drawn
   * changes (pan and zoom do not change what covers a point of the frame). null: not tested yet this frame (budget).
   */
  private anchorVisible(
    id: string,
    i: number,
    x: number,
    y: number,
    budget: { n: number },
  ): boolean | null {
    if (this.visVersion !== this.drawVersion) {
      this.visCache.clear();
      this.visVersion = this.drawVersion;
    }

    const key = `${id}|${i}`;
    const known = this.visCache.get(key);

    if (known !== undefined) return known;

    if (budget.n <= 0) return null;
    budget.n--;
    const r = this.host.getBoundingClientRect();
    let result = false;

    for (const el of document.elementsFromPoint(r.left + x, r.top + y)) {
      if (!this.stage.contains(el) || el === this.stage) continue;

      if (!(el instanceof SVGGeometryElement)) continue;

      if (el.closest('[data-system="body"]')) continue;
      const g = el.closest("[data-node]");
      const hit = g?.getAttribute("data-node");

      if (!hit) break; // an unnamed shape covers it
      result = hit === id || this.isAncestor(id, hit) || this.isAncestor(hit, id);
      break;
    }

    this.visCache.set(key, result);

    return result;
  }

  private isAncestor(ancestor: string, id: string) {
    let n = this.nodes.get(id);

    while (n?.parent) {
      if (n.parent === ancestor) return true;
      n = this.nodes.get(n.parent);
    }

    return false;
  }

  private drawLabels(obstacles: Rect[]) {
    // Visibility tests are hit tests: fewer per frame while the picture moves, the rest when it settles.
    const moving = this.anim || this.pending || performance.now() - this.lastSet < 200;
    const budget = { n: moving ? 10 : 80 };

    if (moving) this.invalidate(); // come back once it settles to finish the tests
    let deferred = false;
    const s = this.safe();
    const area = { x: s.x + 4, y: s.y + 4, w: s.w - 8, h: s.h - 8 };

    const cx = s.x + s.w / 2,
      cy = s.y + s.h / 2;

    const candidates: Candidate[] = [];

    for (const node of this.nodes.values()) {
      if (!node.zoom.label) continue;
      const fade = this.labelFade(node);
      const selected = this.selected === node.id;

      if (fade < 0.5 && !selected) continue;

      if (this.selected && !this.inSelection(node.id)) continue;

      // A coarse part a regional drawing has taken over is named there by its finer parts.
      if (!selected && (this.supersede.get(node.id) ?? 0) > 0.5) continue;

      if (!this.nodeShown(node)) continue;
      const a = node.views[this.view];

      if (!a) continue;

      // The anchor nearest the middle of the screen, inside the safe area, on a drawing that is shown, and where
      // the structure itself is what is drawn on top (merge pass: never on a shape that is covered or switched off).
      const options: {
        x: number;
        y: number;
        side: string;
        d: number;
        i: number;
        unchecked: boolean;
      }[] = [];

      a.anchors.forEach((an, i) => {
        if (an.file && !this.anchorFileShown(an.file)) return;
        const [x, y] = this.toScreen(an.x, an.y);

        if (x < area.x || x > area.x + area.w || y < area.y || y > area.y + area.h) return;
        options.push({
          x,
          y,
          side: an.side,
          d: (x - cx) ** 2 + (y - cy) ** 2,
          i,
          unchecked: !!an.unchecked,
        });
      });
      options.sort((p, q) => p.d - q.d);
      let best: (typeof options)[number] | null = null;

      for (const o of options) {
        const v = this.anchorVisible(node.id, o.i, o.x, o.y, budget);

        if (v === null) deferred = true;

        if (v) {
          best = o;
          break;
        }
      }

      if (!best) continue;
      const system = node.level === "system";

      const text =
        node.name[this.lang] +
        (node.placeholder ? " *" : "") +
        (best.unchecked ? (this.lang === "de" ? " (ungeprüft)" : " (unchecked)") : "");

      const w = this.textWidth(text, system) + 8;
      const h = system ? 19 : 17;
      // The part's own box on this side, to see whether the label fits on it.
      const [bx, by, bw, bh] = a.box;
      let box = { x: bx, y: by, w: bw, h: bh };

      if (best.side !== "mid") {
        const leftHalf = (best.side === "right") === (this.view === "front");
        box = leftHalf
          ? { x: bx, y: by, w: Math.max(0, -bx), h: bh }
          : { x: 0, y: by, w: bx + bw, h: bh };
      }

      const [sx, sy] = this.toScreen(box.x, box.y);
      candidates.push({
        id: node.id,
        text,
        ax: best.x,
        ay: best.y,
        w,
        h,
        priority: node.priority + (selected ? 1000 : 0) + (this.prevPlaced.has(node.id) ? 4 : 0),
        size: box.w * box.h,
        fits: box.w * this.k >= w + 10 && box.h * this.k >= h + 8,
        box: { x: sx, y: sy, w: box.w * this.k, h: box.h * this.k },
        fade: selected ? 1 : fade,
      });
    }

    const placed = placeLabels(candidates, area, obstacles);
    this.placedLabels = placed;
    this.prevPlaced = new Set(placed.map((p) => p.id));

    const seen = new Set<string>();

    for (const p of placed) {
      seen.add(p.id);
      // SAFETY: every placed label belongs to a node of the manifest (place() looks it up first).
      const node = this.nodes.get(p.id) as AtlasNode;
      let el = this.labelEls.get(p.id);

      if (!el) {
        const g = document.createElementNS(NS, "g");
        g.setAttribute(
          "class",
          `label level-${node.level}${node.placeholder ? " placeholder" : ""}`,
        );
        g.setAttribute("data-label", p.id);
        const line = document.createElementNS(NS, "line");
        const dot = document.createElementNS(NS, "circle");
        dot.setAttribute("r", "2.2");
        const text = document.createElementNS(NS, "text");
        g.append(line, dot, text);
        this.labelLayer.append(g);
        el = { g, line, dot, text, w: 0, key: "" };
        this.labelEls.set(p.id, el);
      }

      if (el.key !== p.text) {
        el.text.textContent = p.text;
        el.key = p.text;
      }

      el.g.style.display = "";
      el.g.style.opacity = p.fade.toFixed(2);
      el.g.classList.toggle("is-selected", this.selected === p.id);
      el.g.classList.toggle("unchecked-label", / \((unchecked|ungeprüft)\)$/.test(p.text));
      el.text.setAttribute("x", (p.x + p.w / 2).toFixed(1));
      el.text.setAttribute("y", (p.y + p.h / 2 + 4.2).toFixed(1));

      if (p.leader) {
        el.line.style.display = "";
        el.dot.style.display = "";
        el.line.setAttribute("x1", p.ax.toFixed(1));
        el.line.setAttribute("y1", p.ay.toFixed(1));
        el.line.setAttribute("x2", p.leader[0].toFixed(1));
        el.line.setAttribute("y2", p.leader[1].toFixed(1));
        el.dot.setAttribute("cx", p.ax.toFixed(1));
        el.dot.setAttribute("cy", p.ay.toFixed(1));
      } else {
        el.line.style.display = "none";
        el.dot.style.display = "none";
      }
    }

    for (const [id, el] of this.labelEls) if (!seen.has(id)) el.g.style.display = "none";

    if (deferred) this.invalidate();
  }

  // ---- marks: what lies under them ------------------------------------------------

  /** The pin or line within reach of a screen point (host coordinates). */
  markAt(x: number, y: number, reach = 16): string | null {
    const [fx, fy, fw, fh] = this.manifest.frame;
    const scr = (px: number, py: number) => this.toScreen(fx + px * fw, fy + py * fh);
    let best: { id: string; d: number } | null = null;

    for (const pin of this.pins) {
      if (pin.view !== this.view) continue;
      const [sx, sy] = scr(pin.x, pin.y);
      const d = Math.hypot(sx - x, sy - y);

      if (d <= reach && (!best || d < best.d)) best = { id: pin.id, d };
    }

    for (const s of this.strokes) {
      if (s.view !== this.view) continue;

      for (let i = 1; i < s.points.length; i++) {
        const [ax, ay] = scr(...s.points[i - 1]);
        const [bx, by] = scr(...s.points[i]);
        const l2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l2));
        const d = Math.hypot(ax + t * (bx - ax) - x, ay + t * (by - ay) - y);

        if (d <= reach && (!best || d < best.d)) best = { id: s.id, d };
      }
    }

    return best?.id ?? null;
  }

  /** Points on the frame (frame units) a mark covers: a pin is a small disc, a line is sampled every 0.5 units. */
  private markSamples(id: string): { view: View; pts: [number, number][] } | null {
    const [fx, fy, fw, fh] = this.manifest.frame;
    const pin = this.pins.find((p) => p.id === id);

    if (pin) {
      const cx = fx + pin.x * fw,
        cy = fy + pin.y * fh;

      const pts: [number, number][] = [[cx, cy]];

      for (let i = 0; i < 8; i++)
        pts.push([cx + Math.cos((i * Math.PI) / 4) * 1.2, cy + Math.sin((i * Math.PI) / 4) * 1.2]);

      return { view: pin.view, pts };
    }

    const s = this.strokes.find((p) => p.id === id);

    if (!s) return null;
    const pts: [number, number][] = [];
    const f = s.points.map(([x, y]) => [fx + x * fw, fy + y * fh]);

    for (let i = 1; i < f.length; i++) {
      const [ax, ay] = f[i - 1],
        [bx, by] = f[i];

      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.5));

      for (let j = 0; j < n; j++) pts.push([ax + ((bx - ax) * j) / n, ay + ((by - ay) * j) / n]);
    }

    if (f.length) {
      // SAFETY: f is not empty here, so its last item is a point.
      pts.push(f[f.length - 1] as [number, number]);
    }

    return { view: s.view, pts };
  }

  /** The body-surface regions a mark lies over (a location, not a finding), by share of its sample points. */
  async over(id: string): Promise<Under[]> {
    const mark = this.markSamples(id);

    if (!mark) return [];

    const wanted = Object.entries(this.manifest.files).filter(
      ([fid, e]) => e.view === mark.view && e.system === "body" && !this.replaced(fid, e),
    );

    await Promise.all(wanted.map(([fid, e]) => this.load(fid, e)));
    const counts = new Map<string, number>();

    for (const [fid] of wanted) {
      const f = this.files.get(fid);

      if (!f) continue;
      const inv = new DOMMatrix(placement(f.entry)).inverse();

      for (const [x, y] of mark.pts) {
        const q = inv.transformPoint(new DOMPoint(x, y));

        for (const group of f.groups) {
          if (group.node === "body") continue;

          const hit = Array.from(group.el.querySelectorAll<SVGGeometryElement>("path")).some((el) =>
            el.isPointInFill(new DOMPoint(q.x, q.y)),
          );

          if (hit) {
            counts.set(group.node, (counts.get(group.node) ?? 0) + 1);
            break;
          }
        }
      }
    }

    return [...counts.entries()]
      .map(([node, n]) => ({ id: node, share: n / mark.pts.length }))
      .sort((a, b) => b.share - a.share);
  }

  /**
   * The structures under a mark, at the finest level drawn there, ordered by the
   * share of the mark's sample points that fall on each. Looks only at the systems
   * switched on, and fetches any regional drawing the mark touches first.
   */
  async under(id: string): Promise<Under[]> {
    const mark = this.markSamples(id);

    if (!mark) return [];

    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;

    for (const [x, y] of mark.pts) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }

    const wanted = Object.entries(this.manifest.files).filter(([fid, e]) => {
      if (
        e.view !== mark.view ||
        e.system === "body" ||
        !this.systems.has(e.system) ||
        this.replaced(fid, e)
      )
        return false;

      if (e.kind === "layer") return true;
      const [rx, ry, rw, rh] = placedRect(e);

      return rx < x1 + 2 && rx + rw > x0 - 2 && ry < y1 + 2 && ry + rh > y0 - 2;
    });

    await Promise.all(wanted.map(([fid, e]) => this.load(fid, e)));

    const rank = levelRank;
    const files = wanted.map(([fid]) => this.files.get(fid)).filter((f): f is LoadedFile => !!f);
    // Hidden things cannot be hit-tested: show them for this one synchronous pass (nothing is painted meanwhile).
    const restore: [HTMLElement | SVGElement, string, string][] = [];

    const reveal = (el: SVGElement) => {
      restore.push([el, el.style.display, el.style.visibility]);
      el.style.display = "";
      el.style.visibility = "hidden";
    };

    for (const f of files) {
      if (f.g.style.display === "none" || f.g.style.visibility === "hidden") reveal(f.g);

      if (f.gp && (f.gp.style.display === "none" || f.gp.style.visibility === "hidden"))
        reveal(f.gp);

      for (const g of f.groups) if (g.el.style.display === "none") reveal(g.el);
    }

    const counts = new Map<string, number>();
    const checkedHit = new Set<string>();

    try {
      type Hit = {
        node: string;
        rank: number;
        el: SVGGeometryElement;
        inv: DOMMatrix;
        box: number[];
        fill: boolean;
        stroke: boolean;
        layerOf: string | null;
        unchecked: boolean;
      };

      // Inside a regional drawing's rectangle, that drawing is the authority for its system: the coarse layer is not asked.
      const regions = files
        .filter((f) => f.entry.kind === "region")
        .map((f) => ({ system: f.entry.system, rect: placedRect(f.entry) }));

      const drawn: Hit[] = [];

      for (const f of files) {
        const place = new DOMMatrix(placement(f.entry));

        for (const group of f.groups) {
          const nodeId = this.named(group.node);
          const node = this.nodes.get(nodeId);
          const r = node ? (rank.get(node.level) ?? 0) : 0;

          if (!r) continue;

          for (const el of group.el.querySelectorAll<SVGGeometryElement>(
            "path, line, polyline, polygon, circle, ellipse, rect",
          )) {
            // Frame <- file (placement) <- element (transforms inside the file).
            let m = new DOMMatrix();

            for (let a: Element | null = el; a && a !== f.g && a !== f.gp; a = a.parentElement) {
              // SAFETY: inside the stage every ancestor up to the file group is an SVG element.
              const t = (a as SVGGraphicsElement).transform?.baseVal?.consolidate();

              if (t)
                m = new DOMMatrix([
                  t.matrix.a,
                  t.matrix.b,
                  t.matrix.c,
                  t.matrix.d,
                  t.matrix.e,
                  t.matrix.f,
                ]).multiply(m);
            }

            const toFrame = place.multiply(m);
            const cs = getComputedStyle(el);
            const sw = cs.stroke !== "none" ? parseFloat(cs.strokeWidth) || 0 : 0;
            const b = el.getBBox();

            const corners = [
              toFrame.transformPoint(new DOMPoint(b.x - sw, b.y - sw)),
              toFrame.transformPoint(new DOMPoint(b.x + b.width + sw, b.y + b.height + sw)),
            ];

            drawn.push({
              node: nodeId,
              rank: r,
              el,
              inv: toFrame.inverse(),
              box: [
                Math.min(corners[0].x, corners[1].x),
                Math.min(corners[0].y, corners[1].y),
                Math.max(corners[0].x, corners[1].x),
                Math.max(corners[0].y, corners[1].y),
              ],
              fill: cs.fill !== "none",
              stroke: sw > 0,
              layerOf: f.entry.kind === "layer" ? f.entry.system : null,
              unchecked: group.unchecked,
            });
          }
        }
      }

      for (const [x, y] of mark.pts) {
        const hits = new Map<string, number>();

        const covered = new Set(
          regions
            .filter(
              ({ rect: [rx, ry, rw, rh] }) => x >= rx && x <= rx + rw && y >= ry && y <= ry + rh,
            )
            .map((r) => r.system),
        );

        for (const s of drawn) {
          if (s.layerOf && covered.has(s.layerOf)) continue;

          if (x < s.box[0] || x > s.box[2] || y < s.box[1] || y > s.box[3]) continue;
          const q = s.inv.transformPoint(new DOMPoint(x, y));
          const pt = new DOMPoint(q.x, q.y);

          if ((s.fill && s.el.isPointInFill(pt)) || (s.stroke && s.el.isPointInStroke(pt))) {
            hits.set(s.node, Math.max(hits.get(s.node) ?? 0, s.rank));

            if (!s.unchecked) checkedHit.add(s.node);
          }
        }

        // The finest level present, per system (merge pass: muscle heads are sub-parts, bones are parts; a muscle head
        // must not hide the bone under it).
        const top = new Map<string, number>();

        for (const [node, r] of hits) {
          const sys = this.nodes.get(node)?.system ?? "";
          top.set(sys, Math.max(top.get(sys) ?? 0, r));
        }

        for (const [node, r] of hits)
          if (r === top.get(this.nodes.get(node)?.system ?? ""))
            counts.set(node, (counts.get(node) ?? 0) + 1);
      }
    } finally {
      for (const [el, display, visibility] of restore.reverse()) {
        el.style.display = display;
        el.style.visibility = visibility;
      }
    }

    return [...counts.entries()]
      .map(([node, n]) => {
        const item: Under = { id: node, share: n / mark.pts.length };

        if (!checkedHit.has(node)) item.unchecked = true;

        return item;
      })
      .sort((a, b) => b.share - a.share);
  }

  /**
   * Merge pass: a part or sub-part drawn but deliberately left unlabelled (the liver's hepatovenous segments, whose
   * layout in the dataset looks wrong) is named as its nearest labelled ancestor in taps and "under the mark".
   */
  named(id: string): string {
    let n = this.nodes.get(id);

    while (
      n &&
      n.system !== "body" &&
      (n.level === "part" || n.level === "sub-part") &&
      n.zoom.label === null &&
      n.parent
    )
      n = this.nodes.get(n.parent);

    return n?.id ?? id;
  }

  // ---- hit testing --------------------------------------------------------------

  hit(clientX: number, clientY: number): string | null {
    const tryAt = (x: number, y: number) => {
      for (const el of document.elementsFromPoint(x, y)) {
        if (!this.stage.contains(el)) continue;
        const g = el.closest("[data-node]");
        const id = g?.getAttribute("data-node");

        if (!id || id === "body") continue;

        return this.named(id);
      }

      return null;
    };

    const direct = tryAt(clientX, clientY);

    if (direct) return direct;

    for (const r of [8, 16]) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const id = tryAt(clientX + Math.cos(a) * r, clientY + Math.sin(a) * r);

        if (id) return id;
      }
    }

    return null;
  }

  // ---- gestures ---------------------------------------------------------------------

  private bindGestures() {
    const el = this.host;
    const pointers = new Map<number, { x: number; y: number }>();

    let pinch: { d: number; mx: number; my: number; k: number; tx: number; ty: number } | null =
      null;

    let pan: {
      x: number;
      y: number;
      tx: number;
      ty: number;
      t: number;
      moved: boolean;
      tap: boolean;
    } | null = null;

    let lastTap = { t: 0, x: 0, y: 0 };

    const local = (e: PointerEvent | WheelEvent) => {
      const r = el.getBoundingClientRect();

      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    const startPinch = () => {
      const [a, b] = [...pointers.values()];
      pinch = {
        d: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        mx: (a.x + b.x) / 2,
        my: (a.y + b.y) / 2,
        k: this.k,
        tx: this.tx,
        ty: this.ty,
      };
    };

    el.addEventListener("pointerdown", (e) => {
      // SAFETY: pointer events on the host element come from elements inside it.
      if ((e.target as Element).closest("[data-ui]")) return;
      el.setPointerCapture(e.pointerId);
      const p = local(e);

      // A mouse has one pointer: drop any entry a missed pointerup left behind, or the next press reads as a pinch.
      if (e.pointerType === "mouse") {
        pointers.clear();
        pinch = null;
      }

      pointers.set(e.pointerId, p);
      this.anim = null;
      this.pending = true;
      this.userMoved = true;

      if (pointers.size === 2) {
        startPinch();

        if (pan) pan.tap = false;
      } else if (pointers.size === 1) {
        pan = {
          x: p.x,
          y: p.y,
          tx: this.tx,
          ty: this.ty,
          t: performance.now(),
          moved: false,
          tap: true,
        };
      }
    });

    el.addEventListener("pointermove", (e) => {
      if (!pointers.has(e.pointerId)) return;
      const p = local(e);
      pointers.set(e.pointerId, p);

      if (pointers.size >= 2 && pinch) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;

        const mx = (a.x + b.x) / 2,
          my = (a.y + b.y) / 2;

        const { min, max } = this.limits();
        const k = Math.min(max, Math.max(min, (pinch.k * d) / pinch.d));
        const fx = (pinch.mx - pinch.tx) / pinch.k;
        const fy = (pinch.my - pinch.ty) / pinch.k;
        this.set(k, mx - fx * k, my - fy * k);

        return;
      }

      if (pan) {
        const dx = p.x - pan.x,
          dy = p.y - pan.y;

        if (!pan.moved && Math.hypot(dx, dy) > 6) pan.moved = true;

        // One finger pans only when zoomed in; a mouse always pans.
        if (pan.moved && (this.isZoomedIn() || e.pointerType === "mouse"))
          this.set(this.k, pan.tx + dx, pan.ty + dy);
      }
    });

    const end = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);

      if (pointers.size === 1) {
        // Back to one finger after a pinch: continue as a pan from here, never a tap.
        const [p] = [...pointers.values()];
        pinch = null;
        pan = {
          x: p.x,
          y: p.y,
          tx: this.tx,
          ty: this.ty,
          t: performance.now(),
          moved: true,
          tap: false,
        };

        return;
      }

      if (pointers.size === 0) {
        this.pending = false;
        pinch = null;
        const p = local(e);

        if (pan?.tap && !pan.moved && performance.now() - pan.t < 450 && e.type === "pointerup") {
          const now = performance.now();

          if (now - lastTap.t < 320 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 30) {
            lastTap = { t: 0, x: 0, y: 0 };
            const { min, max } = this.limits();
            const k = Math.min(max, Math.max(min, this.k * 2.5));

            const fx = (p.x - this.tx) / this.k,
              fy = (p.y - this.ty) / this.k;

            this.go([k, p.x - fx * k, p.y - fy * k], true);
          } else {
            lastTap = { t: now, x: p.x, y: p.y };
            const mark = this.markAt(p.x, p.y);

            if (mark) {
              this.onMark(mark);
              pan = null;
              this.invalidate();

              return;
            }

            const id = this.hit(e.clientX, e.clientY);
            this.selected = id;
            this.lodDirty = true;
            this.onSelect(id);
          }
        }

        pan = null;
        this.invalidate();
      }
    };

    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener("lostpointercapture", end);

    el.addEventListener(
      "wheel",
      (e) => {
        // SAFETY: pointer events on the host element come from elements inside it.
        if ((e.target as Element).closest("[data-ui]")) return;
        e.preventDefault();
        this.anim = null;
        this.userMoved = true;
        const p = local(e);
        const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
        const factor = Math.exp(-e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.0022));
        this.zoomBy(factor, p.x, p.y);
      },
      { passive: false },
    );

    // Safari's own pinch gestures.
    for (const type of ["gesturestart", "gesturechange"])
      el.addEventListener(type, (e) => e.preventDefault());
  }

  // ---- stress test: clone every loaded layer N - 1 times ------------------------------

  stress(copies: number) {
    for (const f of this.files.values()) {
      if (f.entry.kind !== "layer" || f.entry.system === "body") continue;

      for (let i = 1; i < copies; i++) {
        // SAFETY: a deep clone of an SVG <g> is an SVG <g>.
        const c = f.g.cloneNode(true) as SVGGElement;
        c.removeAttribute("data-file");
        c.setAttribute("data-clone", String(i));
        f.g.parentElement?.append(c);
      }
    }

    this.lodDirty = true;
    this.invalidate();
  }

  geometryStats() {
    const els = this.stage.querySelectorAll("path, line, polyline, polygon, circle, ellipse, rect");
    let dBytes = 0;
    let segments = 0;

    for (const el of els) {
      const d = el.getAttribute("d");

      if (d) {
        dBytes += d.length;
        segments += (d.match(/[MLHVCSQTAZmlhvcsqtaz]/g) ?? []).length;
      } else segments += 1;
    }

    return { elements: els.length, dBytes, segments, markupBytes: this.stage.outerHTML.length };
  }
}

export function placedRect(entry: AtlasFile): Box {
  if ("rect" in entry.place) {
    // SAFETY: the build writes a rect as four numbers, x, y, width and height.
    return entry.place.rect as Box;
  }

  const [a, , , d, e, f] = entry.place.matrix;
  const [vx, vy, vw, vh] = entry.viewBox;

  return [vx * a + e, vy * d + f, vw * a, vh * d];
}
