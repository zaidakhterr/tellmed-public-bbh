import {
  EraserIcon,
  FullScreenIcon,
  Location01Icon,
  MinusSignIcon,
  Pen01Icon,
  PlusSignIcon,
  Undo02Icon,
} from "@hugeicons/core-free-icons";
import { type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/Icon.tsx";
import { api, failure } from "../api.ts";
import {
  BodyFigure,
  bodyFrame,
  bodyStage,
  bodyStageViewBox,
  framePoint,
  onBody,
  partAt,
  partName,
  partsUnder,
  pinPoints,
  stagePoint,
} from "../atlas/Body.tsx";
import { AtlasCredit } from "../atlas/Credit.tsx";
import { bounds, type Point, simplify } from "../atlas/strokes.ts";
import { Button } from "../components/ui/button.tsx";
import { defineStrings, useStrings } from "../i18n/index.ts";

export type BodyPinsProps = {
  intakeId: string;
  /** The clinic portal shows the patient's pins without letting staff move them. */
  readOnly?: boolean;
  /** Told the number of marks (pins and lines) once loaded and on every change, before the save lands. */
  onCount?: (count: number) => void;
};

const strings = defineStrings({
  en: {
    label: "Body picture",
    front: "Front",
    back: "Back",
    muscles: "Muscles",
    skeleton: "Skeleton",
    start: "Circle or tap where it hurts",
    hint: "Draw round the place, or tap to drop a pin. Tap a pin to remove it.",
    noPins: "Nothing marked on this side.",
    draw: "Draw",
    pin: "Pin",
    undo: "Undo",
    clear: "Clear this side",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    wholeBody: "Whole body",
    marked: "Marked:",
    line: "Drawn line",
    loading: "Loading…",
    saving: "Saving…",
    saved: "Saved",
    failed: "Could not save. Tap again to retry.",
    loadFailed: "Could not load the pins.",
    under: "Under each mark on this picture (where it is, not a finding):",
    lineMark: "Line",
    nothingUnder: "no named structure",
    offBody: "Mark a place on the body",
  },
  de: {
    label: "Körperbild",
    front: "Vorne",
    back: "Hinten",
    muscles: "Muskeln",
    skeleton: "Skelett",
    start: "Kreisen oder tippen Sie, wo es weh tut",
    hint: "Umkreisen Sie die Stelle oder tippen Sie für einen Punkt. Tippen Sie auf einen Punkt, um ihn zu entfernen.",
    noPins: "Auf dieser Seite ist nichts markiert.",
    draw: "Zeichnen",
    pin: "Punkt",
    undo: "Rückgängig",
    clear: "Diese Seite leeren",
    zoomIn: "Vergrößern",
    zoomOut: "Verkleinern",
    wholeBody: "Ganzer Körper",
    marked: "Markiert:",
    line: "Gezeichnete Linie",
    loading: "Wird geladen…",
    saving: "Wird gespeichert…",
    saved: "Gespeichert",
    failed: "Speichern fehlgeschlagen. Bitte erneut tippen.",
    loadFailed: "Die Punkte konnten nicht geladen werden.",
    under: "Unter jeder Markierung auf diesem Bild (nur der Ort, kein Befund):",
    lineMark: "Linie",
    nothingUnder: "keine benannte Struktur",
    offBody: "Markieren Sie eine Stelle am Körper",
  },
});

/** The server's body regions (`apps/server/src/pins/regions.ts`), named. Sides are the patient's. */
const regionNames = defineStrings({
  en: {
    head: "Head",
    "neck-shoulders": "Neck and shoulders",
    chest: "Chest",
    "upper-back": "Upper back",
    abdomen: "Abdomen",
    "lower-back": "Lower back",
    "pelvis-hips": "Pelvis and hips",
    "arm-right": "Right arm",
    "arm-left": "Left arm",
    "arm-both": "Arms",
    "hand-right": "Right hand",
    "hand-left": "Left hand",
    "hand-both": "Hands",
    "thigh-right": "Right thigh",
    "thigh-left": "Left thigh",
    "thigh-both": "Thighs",
    "knee-right": "Right knee",
    "knee-left": "Left knee",
    "knee-both": "Knees",
    "lower-leg-right": "Right lower leg",
    "lower-leg-left": "Left lower leg",
    "lower-leg-both": "Lower legs",
    "foot-right": "Right foot",
    "foot-left": "Left foot",
    "foot-both": "Feet",
  },
  de: {
    head: "Kopf",
    "neck-shoulders": "Nacken und Schultern",
    chest: "Brust",
    "upper-back": "Oberer Rücken",
    abdomen: "Bauch",
    "lower-back": "Unterer Rücken",
    "pelvis-hips": "Becken und Hüften",
    "arm-right": "Rechter Arm",
    "arm-left": "Linker Arm",
    "arm-both": "Arme",
    "hand-right": "Rechte Hand",
    "hand-left": "Linke Hand",
    "hand-both": "Hände",
    "thigh-right": "Rechter Oberschenkel",
    "thigh-left": "Linker Oberschenkel",
    "thigh-both": "Oberschenkel",
    "knee-right": "Rechtes Knie",
    "knee-left": "Linkes Knie",
    "knee-both": "Knie",
    "lower-leg-right": "Rechter Unterschenkel",
    "lower-leg-left": "Linker Unterschenkel",
    "lower-leg-both": "Unterschenkel",
    "foot-right": "Rechter Fuß",
    "foot-left": "Linker Fuß",
    "foot-both": "Füße",
  },
});

type View = "front" | "back";

type Pin = {
  view: View;
  x: number;
  y: number;
  part: string | null;
  layer: string | null;
  note: string | null;
};

type Stroke = { view: View; points: Point[] };

type Box = { x: number; y: number; width: number; height: number };

type Tool = "draw" | "pin";

/**
 * The layers a patient may pick per view, the first one shown first: the skeleton, whose
 * tiles are almost all checked against the dataset, then the partly unchecked muscles.
 */
const layersByView: Record<View, { id: string; label: "muscles" | "skeleton" }[]> = {
  front: [
    { id: "skeleton", label: "skeleton" },
    { id: "muscles", label: "muscles" },
  ],
  back: [
    { id: "skeleton-back", label: "skeleton" },
    { id: "muscles-back", label: "muscles" },
  ],
};

const maxZoom = 6;

/** Opening zoom stops here, so a small region still shows a little of what is around it. */
const openingZoom = 3;

const ink = "#e11d48";

type Zoom = { scale: number; x: number; y: number };

const noZoom: Zoom = { scale: 1, x: 0, y: 0 };

function between(value: number, low: number, high: number) {
  return Math.min(high, Math.max(low, value));
}

/** Keep the zoomed picture covering its box. */
function clamp(zoom: Zoom, width: number, height: number): Zoom {
  const scale = between(zoom.scale, 1, maxZoom);

  return {
    scale,
    x: between(zoom.x, width - width * scale, 0),
    y: between(zoom.y, height - height * scale, 0),
  };
}

/** Zoom to `scale` keeping the box point (px, py) where it is. */
function zoomAround(zoom: Zoom, scale: number, px: number, py: number): Zoom {
  const ratio = scale / zoom.scale;

  return { scale, x: px - (px - zoom.x) * ratio, y: py - (py - zoom.y) * ratio };
}

/**
 * The zoom that shows `target` (0 to 1 on the body frame) in the middle of a
 * width × height box, with a margin round it. The picture fits the box as
 * `xMidYMid meet`, the same fit `framePoint` reads back.
 */
function zoomOnto(target: Box, width: number, height: number): Zoom {
  const fit = Math.min(width / bodyStage.width, height / bodyStage.height);
  const left = (width - bodyStage.width * fit) / 2;
  const top = (height - bodyStage.height * fit) / 2;
  const x = left + (bodyFrame.x + target.x * bodyFrame.width - bodyStage.x) * fit;
  const y = top + (bodyFrame.y + target.y * bodyFrame.height - bodyStage.y) * fit;
  const w = target.width * bodyFrame.width * fit;
  const h = target.height * bodyFrame.height * fit;
  const scale = between(Math.min(width / (w * 1.5), height / (h * 1.5)), 1, openingZoom);

  return clamp(
    { scale, x: width / 2 - (x + w / 2) * scale, y: height / 2 - (y + h / 2) * scale },
    width,
    height,
  );
}

/** A box round the marks, at least a knee's size, for the clinic's opening zoom. */
function aroundMarks(points: Point[]): Box | undefined {
  const box = bounds(points);

  if (!box) return undefined;

  const width = Math.max(box.width, 0.3);
  const height = Math.max(box.height, 0.2);

  return {
    x: box.x + box.width / 2 - width / 2,
    y: box.y + box.height / 2 - height / 2,
    width,
    height,
  };
}

function pathOf(points: readonly Point[]) {
  return points
    .map(([x, y], index) => {
      const at = stagePoint(x, y);

      return `${index === 0 ? "M" : "L"}${at.x.toFixed(2)} ${at.y.toFixed(2)}`;
    })
    .join(" ");
}

type Gesture = {
  startX: number;
  startY: number;
  moved: boolean;
  pinched: boolean;
  base: Zoom;
  pinch?: { distance: number; midX: number; midY: number };
};

function usePins(intakeId: string) {
  const [pins, setPins] = useState<Pin[]>([]);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [canEdit, setCanEdit] = useState(false);

  const [opening, setOpening] = useState<{
    focus: { region: keyof (typeof regionNames)["en"]; view: View; box: Box } | null;
    marked: { region: keyof (typeof regionNames)["en"] | null; view: View } | null;
  }>({ focus: null, marked: null });

  const [state, setState] = useState<"loading" | "ready" | "saving" | "saved" | "failed" | "error">(
    "loading",
  );

  const queue = useRef(Promise.resolve());
  const pending = useRef(0);

  useEffect(() => {
    let current = true;

    setState("loading");
    void (async () => {
      const response = await api.pins[":intakeId"].$get({ param: { intakeId } });

      if (!response.ok) throw await failure(response);

      const body = await response.json();

      if (!current) return;
      setPins(body.pins);
      setStrokes(body.strokes);
      setCanEdit(body.canEdit);
      setOpening({ focus: body.focus, marked: body.marked });
      setState("ready");
    })().catch(() => {
      if (current) setState("error");
    });

    return () => {
      current = false;
    };
  }, [intakeId]);

  /** Show the change at once and save pins and strokes together, one request after another. */
  function change(nextPins: Pin[], nextStrokes: Stroke[]) {
    setPins(nextPins);
    setStrokes(nextStrokes);
    setState("saving");
    pending.current += 1;
    queue.current = queue.current.then(async () => {
      let ok = false;

      try {
        const response = await api.pins[":intakeId"].$put({
          param: { intakeId },
          json: { pins: nextPins, strokes: nextStrokes },
        });

        ok = response.ok;
      } catch {
        ok = false;
      }

      pending.current -= 1;

      if (!ok) setState("failed");
      else if (pending.current === 0) setState("saved");
    });
  }

  return { pins, strokes, canEdit, opening, state, change };
}

/**
 * The body picture with the patient's pins and drawn lines. Loads and saves
 * its own marks through /api/pins. Positions are 0 to 1 on the shared body
 * frame; the part id under a pin is a best-effort label.
 *
 * It opens on the place the patient talked about (the server's `focus`); the
 * clinic's read-only view opens on the marks and names their region.
 */
export function BodyPins({ intakeId, readOnly = false, onCount }: BodyPinsProps) {
  const t = useStrings(strings);
  const names = useStrings(regionNames);
  const { pins, strokes, canEdit, opening, state, change } = usePins(intakeId);
  const onCountRef = useRef(onCount);
  const loaded = state !== "loading" && state !== "error";
  const marks = pins.length + strokes.length;

  onCountRef.current = onCount;

  useEffect(() => {
    if (loaded) onCountRef.current?.(marks);
  }, [loaded, marks]);

  const editable = canEdit && !readOnly;
  const [view, setView] = useState<View>("front");
  const [tool, setTool] = useState<Tool>("draw");
  const [hinted, setHinted] = useState(true);
  const [draft, setDraft] = useState<Point[]>();

  const [layers, setLayers] = useState<Record<View, string>>({
    front: "skeleton",
    back: "skeleton-back",
  });

  const layer = layers[view];
  // The layer whose figure is in the page: the clinic's names are read from its geometry.
  const [drawnLayer, setDrawnLayer] = useState<string>();
  const [zoom, setZoom] = useState<Zoom>(noZoom);
  // The zoom for listeners outside React's events (the trackpad pinch).
  const zoomRef = useRef(zoom);

  zoomRef.current = zoom;
  // Zooms the app makes (opening, buttons) glide; fingers move the picture directly.
  const [glide, setGlide] = useState(false);
  const [focused, setFocused] = useState<string>();
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<SVGSVGElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<Gesture>(undefined);
  const drawing = useRef<Point[]>(undefined);
  const opened = useRef(false);
  const shown = pins.flatMap((pin, index) => (pin.view === view ? [{ pin, index }] : []));
  const lines = strokes.filter((stroke) => stroke.view === view);
  const counts = { front: 0, back: 0 };

  for (const pin of pins) counts[pin.view] += 1;

  for (const stroke of strokes) counts[stroke.view] += 1;

  function size() {
    return { width: box.current?.clientWidth ?? 1, height: box.current?.clientHeight ?? 1 };
  }

  // Once loaded, open on the region: the clinic on the marks, the patient on what they named.
  useEffect(() => {
    if (opened.current || (state !== "ready" && state !== "error")) return;

    opened.current = true;

    const marked = opening.marked;

    const target: { view: View; box?: Box; region?: string } | undefined =
      readOnly && marked
        ? {
            view: marked.view,
            box: aroundMarks([
              ...pins.flatMap((pin): Point[] => (pin.view === marked.view ? [[pin.x, pin.y]] : [])),
              ...strokes.flatMap((stroke) => (stroke.view === marked.view ? stroke.points : [])),
            ]),
            region: marked.region ?? undefined,
          }
        : opening.focus && !readOnly
          ? { view: opening.focus.view, box: opening.focus.box, region: opening.focus.region }
          : undefined;

    if (!target) return;

    setView(target.view);

    const goal = target.box;

    if (!goal) return;

    // A frame later, so the picture is drawn whole first and then glides in.
    requestAnimationFrame(() => {
      const { width, height } = size();

      setGlide(true);
      setZoom(zoomOnto(goal, width, height));
      setFocused(target.region ?? "marks");
    });
  }, [state, opening, readOnly, pins, strokes]);

  // A laptop trackpad's pinch zooms the picture, not the page, round the pointer. Chrome, Edge and
  // Firefox send it as a wheel event with ctrlKey; Safari sends its own gesture events.
  useEffect(() => {
    const element = box.current;

    if (!element) return;

    let safariBase = 1;

    function zoomTo(scale: (before: number) => number, clientX: number, clientY: number) {
      if (!element) return;

      const rect = element.getBoundingClientRect();

      setGlide(false);
      setZoom((before) =>
        clamp(
          zoomAround(
            before,
            between(scale(before.scale), 1, maxZoom),
            clientX - rect.left,
            clientY - rect.top,
          ),
          rect.width,
          rect.height,
        ),
      );
    }

    function wheel(event: WheelEvent) {
      if (!event.ctrlKey) return;

      event.preventDefault();
      zoomTo((before) => before * Math.exp(-event.deltaY * 0.01), event.clientX, event.clientY);
    }

    function gestureStart(event: Event) {
      event.preventDefault();
      safariBase = zoomRef.current.scale;
    }

    function gestureChange(event: Event) {
      event.preventDefault();

      if (!("scale" in event && "clientX" in event && "clientY" in event)) return;

      zoomTo(() => safariBase * Number(event.scale), Number(event.clientX), Number(event.clientY));
    }

    element.addEventListener("wheel", wheel, { passive: false });
    element.addEventListener("gesturestart", gestureStart);
    element.addEventListener("gesturechange", gestureChange);

    return () => {
      element.removeEventListener("wheel", wheel);
      element.removeEventListener("gesturestart", gestureStart);
      element.removeEventListener("gesturechange", gestureChange);
    };
  }, []);

  function zoomBy(factor: number) {
    const { width, height } = size();

    setGlide(true);
    setZoom((before) =>
      clamp(
        zoomAround(before, between(before.scale * factor, 1, maxZoom), width / 2, height / 2),
        width,
        height,
      ),
    );
  }

  function wholeBody() {
    setGlide(true);
    setZoom(noZoom);
  }

  // Turning the body keeps the place in view: the back is the front mirrored on the same frame,
  // so the zoom stays and its horizontal offset is mirrored (the head stays on the head).
  function showView(next: View) {
    if (next === view) return;

    const { width, height } = size();

    setView(next);
    setGlide(false);
    setZoom((before) =>
      clamp({ ...before, x: width - width * before.scale - before.x }, width, height),
    );
  }

  function tap(clientX: number, clientY: number, target: Element) {
    if (!editable || !stage.current) return;

    const hit = target.closest("[data-pin]")?.getAttribute("data-pin");

    if (hit) {
      change(
        pins.filter((_, index) => index !== Number(hit)),
        strokes,
      );

      return;
    }

    const point = framePoint(stage.current, clientX, clientY);

    if (point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) return;

    if (!onBody(layer, point.x, point.y)) {
      toast(t.offBody, { id: "off-body" });

      return;
    }

    change(
      [
        ...pins,
        {
          view,
          x: Math.round(point.x * 10000) / 10000,
          y: Math.round(point.y * 10000) / 10000,
          part: partAt(layer, clientX, clientY) ?? null,
          layer,
          note: null,
        },
      ],
      strokes,
    );
  }

  function at(clientX: number, clientY: number): Point | undefined {
    if (!stage.current) return undefined;

    const point = framePoint(stage.current, clientX, clientY);

    return [point.x, point.y];
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    setHinted(false);
    setGlide(false);

    const touching = [...pointers.current.values()];
    const [a, b] = touching;

    if (touching.length === 1 && a) {
      gesture.current = { startX: a.x, startY: a.y, moved: false, pinched: false, base: zoom };

      const first = editable && tool === "draw" ? at(a.x, a.y) : undefined;

      drawing.current = first ? [first] : undefined;
    } else if (a && b && gesture.current) {
      const rect = event.currentTarget.getBoundingClientRect();

      // A second finger zooms: the line in progress is dropped.
      drawing.current = undefined;
      setDraft(undefined);
      gesture.current = {
        ...gesture.current,
        pinched: true,
        base: zoom,
        pinch: {
          distance: Math.hypot(a.x - b.x, a.y - b.y) || 1,
          midX: (a.x + b.x) / 2 - rect.left,
          midY: (a.y + b.y) / 2 - rect.top,
        },
      };
    }
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const current = gesture.current;

    if (!current || !pointers.current.has(event.pointerId)) return;

    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    const { width, height } = size();
    const [a, b] = [...pointers.current.values()];

    if (a && b && current.pinch) {
      const rect = event.currentTarget.getBoundingClientRect();
      const { distance, midX, midY } = current.pinch;

      const scale = between(
        (current.base.scale * Math.hypot(a.x - b.x, a.y - b.y)) / distance,
        1,
        maxZoom,
      );

      const anchored = zoomAround(current.base, scale, midX, midY);
      const nowX = (a.x + b.x) / 2 - rect.left;
      const nowY = (a.y + b.y) / 2 - rect.top;

      setZoom(
        clamp({ scale, x: anchored.x + nowX - midX, y: anchored.y + nowY - midY }, width, height),
      );

      return;
    }

    if (!a) return;

    const dx = a.x - current.startX;
    const dy = a.y - current.startY;

    if (Math.hypot(dx, dy) > 8) current.moved = true;

    const line = drawing.current;

    if (line) {
      const point = at(a.x, a.y);

      if (point) line.push(point);

      if (current.moved) setDraft([...line]);

      return;
    }

    if (current.moved && !current.pinched && current.base.scale > 1) {
      setZoom(
        clamp(
          { scale: current.base.scale, x: current.base.x + dx, y: current.base.y + dy },
          width,
          height,
        ),
      );
    }
  }

  function pointerUp(event: PointerEvent<HTMLDivElement>) {
    const current = gesture.current;
    const line = drawing.current;

    pointers.current.delete(event.pointerId);

    if (pointers.current.size > 0) return;

    gesture.current = undefined;
    drawing.current = undefined;
    setDraft(undefined);

    if (!current || current.pinched || event.type !== "pointerup") return;

    if (current.moved && line) {
      const points = simplify(line);

      // A line may cross the outline (a circle round a wrist does), but one that never touches the
      // body is dropped.
      if (points.length >= 2 && points.some(([x, y]) => onBody(layer, x, y))) {
        change(pins, [...strokes, { view, points }]);
      } else if (points.length >= 2) {
        toast(t.offBody, { id: "off-body" });
      }

      return;
    }

    if (!current.moved) {
      // The pointer was captured by the box, so find what is under it now.
      const target = document.elementFromPoint(event.clientX, event.clientY) ?? event.currentTarget;

      tap(event.clientX, event.clientY, target);
    }
  }

  function undo() {
    const last = strokes.findLastIndex((stroke) => stroke.view === view);

    if (last >= 0) {
      change(
        pins,
        strokes.filter((_, index) => index !== last),
      );
    }
  }

  function clearView() {
    change(
      pins.filter((pin) => pin.view !== view),
      strokes.filter((stroke) => stroke.view !== view),
    );
  }

  // The clinic sees what lies under each mark on the layer shown, read from its position (the
  // truth) rather than the part id saved with it, which may name a structure of another version.
  const under = useMemo(() => {
    if (!readOnly || drawnLayer !== layer) return undefined;

    const name = (part: string) => partName(layer, part) ?? part;

    return {
      pins: pins.flatMap((pin) =>
        pin.view === view
          ? [
              partsUnder(layer, pinPoints(pin.x, pin.y))
                .slice(0, 2)
                .map((each) => name(each.part)),
            ]
          : [],
      ),
      lines: strokes.flatMap((stroke) =>
        stroke.view === view
          ? [
              partsUnder(
                layer,
                stroke.points.map(([x, y]) => ({ x, y })),
              )
                .slice(0, 3)
                .map((each) => `${name(each.part)} ${Math.round(each.share * 100)} %`),
            ]
          : [],
      ),
    };
  }, [readOnly, drawnLayer, layer, pins, strokes, view]);

  const pinSize = (readOnly ? 9 : 7) / zoom.scale;
  const inkWidth = 3.2 / zoom.scale;
  const markedRegion = readOnly ? opening.marked?.region : undefined;

  const status =
    state === "loading"
      ? t.loading
      : state === "saving"
        ? t.saving
        : state === "saved"
          ? t.saved
          : state === "failed"
            ? t.failed
            : state === "error"
              ? t.loadFailed
              : "";

  // Buttons on the picture must not start a gesture underneath.
  const own = (event: PointerEvent) => event.stopPropagation();

  return (
    <section
      aria-label={t.label}
      className="space-y-2"
      data-intake={intakeId}
      data-read-only={readOnly}
      data-pins-state={state}
      data-pin-count={pins.length}
      data-stroke-count={strokes.length}
      data-view={view}
      data-tool={editable ? tool : "none"}
      data-focus={focused ?? "none"}
      data-zoom={zoom.scale.toFixed(2)}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex gap-1 rounded-full bg-muted p-[3px]">
          {(["front", "back"] as const).map((each) => (
            <Button
              key={each}
              size="sm"
              variant={view === each ? "default" : "ghost"}
              aria-pressed={view === each}
              onClick={() => showView(each)}
            >
              {t[each]}
              {counts[each] > 0 && (
                <span className="ml-1 rounded-full bg-red-600 px-1.5 text-[0.7rem] text-white">
                  {counts[each]}
                </span>
              )}
            </Button>
          ))}
        </div>
        {layersByView[view].length > 1 && (
          <div className="flex gap-1">
            {layersByView[view].map((each) => (
              <Button
                key={each.id}
                size="sm"
                variant={layer === each.id ? "outline" : "ghost"}
                aria-pressed={layer === each.id}
                onClick={() => setLayers((before) => ({ ...before, [view]: each.id }))}
              >
                {t[each.label]}
              </Button>
            ))}
          </div>
        )}
      </div>

      <div
        ref={box}
        className="relative h-[58dvh] max-h-[560px] min-h-[360px] touch-none select-none overflow-hidden overscroll-contain rounded-xl bg-white ring-1 ring-border"
        data-pins-box
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerCancel={pointerUp}
      >
        <div
          className="absolute inset-0 origin-top-left"
          style={{
            transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})`,
            transition: glide ? "transform 600ms cubic-bezier(0.22, 1, 0.36, 1)" : "none",
          }}
        >
          <BodyFigure key={layer} layerId={layer} onDrawn={setDrawnLayer} />
          <svg
            ref={stage}
            data-stage
            viewBox={bodyStageViewBox}
            className="pointer-events-none absolute inset-0 h-full w-full"
            role="img"
            aria-label={t.label}
          >
            {[...lines, ...(draft ? [{ view, points: draft }] : [])].map((stroke, index) => (
              <path
                key={`${index}-${stroke.points.length}`}
                data-stroke={index}
                aria-label={t.line}
                d={pathOf(stroke.points)}
                fill="none"
                stroke={ink}
                strokeOpacity={0.9}
                strokeWidth={inkWidth}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
            {shown.map(({ pin, index }, position) => {
              const spot = stagePoint(pin.x, pin.y);
              const name = under?.pins[position]?.[0] ?? partName(pin.layer, pin.part);

              return (
                <g
                  key={`${index}-${pin.x}-${pin.y}`}
                  data-pin={index}
                  className={editable ? "pointer-events-auto cursor-pointer" : ""}
                >
                  <circle cx={spot.x} cy={spot.y} r={pinSize * 2} fill="transparent" />
                  <circle
                    cx={spot.x}
                    cy={spot.y}
                    r={pinSize}
                    fill="#ef4444"
                    fillOpacity={0.85}
                    stroke="#ffffff"
                    strokeWidth={pinSize / 3.5}
                  />
                  <text
                    x={spot.x}
                    y={spot.y}
                    dy="0.35em"
                    textAnchor="middle"
                    fontSize={pinSize * 1.2}
                    fontWeight={700}
                    fill="#ffffff"
                  >
                    {position + 1}
                  </text>
                  {readOnly && name && (
                    <text
                      x={spot.x + pinSize * 1.5}
                      y={spot.y}
                      dy="0.35em"
                      fontSize={pinSize * 1.3}
                      fontWeight={600}
                      fill="#111827"
                      stroke="#ffffff"
                      strokeWidth={pinSize / 3}
                      paintOrder="stroke"
                    >
                      {name}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        {editable && (
          <div
            className={`pointer-events-none absolute inset-x-12 bottom-3 flex justify-center transition-opacity duration-500 ${hinted ? "opacity-100" : "opacity-0"}`}
            aria-hidden={!hinted}
            data-start-hint
          >
            <span className="rounded-full bg-neutral-900/80 px-3 py-1.5 text-center text-xs font-medium text-white shadow">
              {t.start}
            </span>
          </div>
        )}

        {editable && (
          <div className="absolute top-2 left-2 flex flex-col gap-1">
            <Button
              size="icon-sm"
              variant={tool === "draw" ? "default" : "secondary"}
              aria-label={t.draw}
              aria-pressed={tool === "draw"}
              onPointerDown={own}
              onClick={() => setTool("draw")}
            >
              <Icon icon={Pen01Icon} />
            </Button>
            <Button
              size="icon-sm"
              variant={tool === "pin" ? "default" : "secondary"}
              aria-label={t.pin}
              aria-pressed={tool === "pin"}
              onPointerDown={own}
              onClick={() => setTool("pin")}
            >
              <Icon icon={Location01Icon} />
            </Button>
          </div>
        )}

        {zoom.scale > 1.01 && (
          <div className="absolute top-2 right-2">
            <Button size="sm" variant="secondary" onPointerDown={own} onClick={wholeBody}>
              <Icon icon={FullScreenIcon} />
              {t.wholeBody}
            </Button>
          </div>
        )}

        {editable && (
          <div className="absolute bottom-2 left-2 flex flex-col gap-1">
            <Button
              size="icon-sm"
              variant="secondary"
              aria-label={t.undo}
              disabled={lines.length === 0}
              onPointerDown={own}
              onClick={undo}
            >
              <Icon icon={Undo02Icon} />
            </Button>
            <Button
              size="icon-sm"
              variant="secondary"
              aria-label={t.clear}
              disabled={lines.length === 0 && shown.length === 0}
              onPointerDown={own}
              onClick={clearView}
            >
              <Icon icon={EraserIcon} />
            </Button>
          </div>
        )}

        <div className="absolute right-2 bottom-2 flex flex-col gap-1">
          <Button
            size="icon-sm"
            variant="secondary"
            aria-label={t.zoomIn}
            onPointerDown={own}
            onClick={() => zoomBy(1.5)}
          >
            <Icon icon={PlusSignIcon} />
          </Button>
          <Button
            size="icon-sm"
            variant="secondary"
            aria-label={t.zoomOut}
            onPointerDown={own}
            onClick={() => zoomBy(1 / 1.5)}
          >
            <Icon icon={MinusSignIcon} />
          </Button>
        </div>
      </div>

      {markedRegion && (
        <p className="text-sm font-medium" data-marked-region={markedRegion}>
          {t.marked} {names[markedRegion]}
        </p>
      )}

      <p className="min-h-5 text-xs text-muted-foreground" aria-live="polite">
        {editable && state !== "failed" && state !== "error" ? `${t.hint} ` : ""}
        {status}
        {readOnly && state === "ready" && shown.length === 0 && lines.length === 0 ? t.noPins : ""}
      </p>

      {readOnly && (shown.length > 0 || lines.length > 0) && (
        <div className="space-y-1 text-sm" data-under-marks={under ? layer : "pending"}>
          <p className="text-xs text-muted-foreground">{t.under}</p>
          <ol className="space-y-1">
            {shown.map(({ pin, index }, position) => {
              const names = under?.pins[position] ?? [];

              return (
                <li key={index} className="flex flex-wrap gap-x-2" data-under-pin={position + 1}>
                  <span className="font-semibold text-destructive">{position + 1}</span>
                  <span data-under-names>
                    {names.length > 0
                      ? names.join(", ")
                      : (partName(pin.layer, pin.part) ?? t.nothingUnder)}
                  </span>
                  {pin.note && <span className="text-muted-foreground">{pin.note}</span>}
                </li>
              );
            })}
            {lines.map((stroke, index) => {
              const names = under?.lines[index] ?? [];

              return (
                <li
                  key={`line-${stroke.points.length}-${index}`}
                  className="flex flex-wrap gap-x-2"
                  data-under-line={index + 1}
                >
                  <span className="font-semibold text-destructive">
                    {t.lineMark} {index + 1}
                  </span>
                  <span data-under-names>
                    {names.length > 0 ? names.join(", ") : t.nothingUnder}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      <AtlasCredit />
    </section>
  );
}
