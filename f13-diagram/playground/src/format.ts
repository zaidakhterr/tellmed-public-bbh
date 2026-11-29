// The level-of-detail manifest (public/atlas/manifest.json). See FORMAT.md.

export type Box = [number, number, number, number];

export type Side = "left" | "right" | "mid";

export type View = "front" | "back";

export type Level = "body" | "system" | "group" | "part" | "sub-part";

/** `file`: the file whose drawing the anchor lies on (merge pass); `unchecked`: that drawing failed the rule. */
export type Anchor = { x: number; y: number; side: Side; file?: string; unchecked?: boolean };

export type Appearance = {
  /** Box on the frame, strokes included. */
  box: Box;
  /** Where a label points; one per side for a paired part. */
  anchors: Anchor[];
  /** Files that draw this node in this view (each holds `<g data-node="<id>">` groups). */
  geometry: string[];
};

/** [from, to] in zoom units; null is open. */
export type Range = [number | null, number | null];

export type AtlasNode = {
  id: string;
  parent: string | null;
  children: string[];
  level: Level;
  system: string;
  name: { en: string; de: string };
  ontology: { fma: string; label: string; match: "exact" | "broader"; source: string } | null;
  placeholder: boolean;
  alsoIn: string[];
  zoom: { draw: Range; label: Range | null };
  priority: number;
  box: Partial<Record<View, Box>>;
  views: Partial<Record<View, Appearance>>;
};

export type AtlasFile = {
  url: string;
  kind: "layer" | "region";
  system: string;
  view: View;
  viewBox: number[];
  /** How the file's own coordinates land on the frame. */
  place: { matrix: number[] } | { rect: number[] };
  bytes: number;
  elements: number;
  segments: number;
  placeholder?: boolean;
  /** Steps aside when a non-fallback file covers the same region (regions) or system (layers) in this view. */
  fallback?: boolean;
  /** Body region a regional drawing covers, patient's side spelled out ("right-knee"). */
  region?: string;
  /** Where the drawing came from: "v1", "placeholder" or "f13". */
  source?: string;
  supersedes?: string[];
  crossfade?: [number, number];
  loadFrom?: number;
  note?: string;
  /** false: the figure failed the pass rule (not every reference structure matched); shown with an "unchecked" mark. */
  checked?: boolean;
  /** A v1 drawing on the old pose, kept only for systems with no new figure. */
  stale?: boolean;
  tile?: string;
  mirrored?: boolean;
  /** Unnamed (dashed) shapes in the file, not in `elements` / `segments`. */
  unmatchedElements?: number;
  unmatchedSegments?: number;
};

export type Manifest = {
  format: string;
  frame: Box;
  zoom: { unit: string; levels: { id: string; from: number | null }[]; fade: number };
  systems: string[];
  /** Depth layers (muscle peels, deep organs): shown behind one control. */
  depthSystems?: string[];
  layers?: Record<string, string>;
  /** Per system, the zoom from which its unnamed (dashed) shapes are drawn. */
  unmatchedFrom?: Record<string, number>;
  drawOrder: string[];
  sources?: string[];
  passRule?: string | null;
  files: Record<string, AtlasFile>;
  nodes: AtlasNode[];
};

/** The matrix [a, b, c, d, e, f] that takes a file's coordinates onto the frame. */
export function placement(file: AtlasFile): number[] {
  if ("matrix" in file.place) return file.place.matrix;
  const [x, y, w, h] = file.place.rect;
  const [vx, vy, vw, vh] = file.viewBox;
  const s = Math.min(w / vw, h / vh); // xMidYMid meet
  const ox = x + (w - vw * s) / 2 - vx * s;
  const oy = y + (h - vh * s) / 2 - vy * s;

  return [s, 0, 0, s, ox, oy];
}
