import DOMPurify from "dompurify";
import { useEffect, useRef, useState } from "react";
import { Figure } from "../Figure.tsx";
import { AtlasCredit } from "./Credit.tsx";
import {
  type AtlasLayer,
  atlasFrame,
  atlasGeneratedAt,
  atlasLayers,
  layerPhoto,
  layerSvg,
} from "./manifest.ts";

/**
 * The body atlas at /dev/atlas (and /?atlas): Espresso's body figures, drawn once
 * by scripts/diagram.ts and saved in f13-diagram/<version>/ (see ./manifest.ts).
 * "Layers" stacks the front-view figures on the skeleton's outline (they share
 * one body template, so they line up);
 * "One at a time" shows a figure as Espresso drew it, with its labels.
 */

/** v2 on: the layers are imported from BodyParts3D renders rather than drawn from words. */
const fromRenders = atlasLayers.some((layer) => layer.description.includes("BodyParts3D"));

/** Bottom to top. Muscles go last and see-through, as they lie over the rest. */
const stackOrder = [
  "skeleton",
  "organs",
  "digestive",
  "respiratory",
  "urinary",
  "endocrine",
  "lymphatic",
  "circulatory",
  "nerves",
  "muscles",
];

/** The colour each layer is drawn in when stacked (set in index.css), for its chip. */
const tints = new Map([
  ["skeleton", "#a8a29e"],
  ["muscles", "#e05a47"],
  ["organs", "#f59e7a"],
  ["circulatory", "#dc2626"],
  ["nerves", "#facc15"],
  ["digestive", "#f97316"],
  ["respiratory", "#f472b6"],
  ["lymphatic", "#22c55e"],
  ["urinary", "#0ea5e9"],
  ["endocrine", "#a855f7"],
]);

/** Stripped from every stacked layer: each figure's own outline, labels and furniture. */
const furniture =
  '[data-part="body"], [data-part="key"], [data-labels], [data-label], [data-role="title"], [data-role="background"], title, desc';

const margin = 8;

/** The shared frame, a little wider than the skeleton's outline. */
const stage = [
  (atlasFrame[0] ?? 0) - margin,
  (atlasFrame[1] ?? 0) - margin,
  (atlasFrame[2] ?? 0) + margin * 2,
  (atlasFrame[3] ?? 0) + margin * 2,
];

const loaded = new Map<string, Promise<string>>();

function load(id: string) {
  const known = loaded.get(id);

  if (known) return known;

  const loading = layerSvg(id);

  loaded.set(id, loading);

  return loading;
}

function useFigures(ids: readonly string[]) {
  const [figures, setFigures] = useState(() => new Map<string, string>());
  const wanted = ids.join(" ");

  useEffect(() => {
    let current = true;

    for (const id of wanted.split(" ").filter(Boolean)) {
      void load(id).then((svg) => {
        if (current) setFigures((before) => new Map(before).set(id, svg));
      });
    }

    return () => {
      current = false;
    };
  }, [wanted]);

  return figures;
}

function byId(id: string) {
  return atlasLayers.find((layer) => layer.id === id);
}

function between(value: number, low: number, high: number) {
  return Math.min(high, Math.max(low, value));
}

/** One figure, cleaned and refitted to the shared frame, with its hidden parts taken out. */
function StackedLayer({
  layer,
  svg,
  outline,
}: {
  layer: AtlasLayer;
  svg: string;
  outline: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = host.current;
    const scale = layer.scale ?? 1;

    if (!element) return;

    const fragment = DOMPurify.sanitize(svg, {
      USE_PROFILES: { svg: true, svgFilters: true },
      RETURN_DOM_FRAGMENT: true,
    });

    const picture = fragment.querySelector("svg");

    if (!picture) return;

    picture.setAttribute("viewBox", stage.map((value) => value * scale).join(" "));
    picture.removeAttribute("width");
    picture.removeAttribute("height");

    if (outline) {
      for (const gone of picture.querySelectorAll(':scope > :not([data-part="body"])'))
        gone.remove();
    } else {
      const hides = layer.stackHides.map((id) => `[data-part="${CSS.escape(id)}"]`);

      for (const gone of picture.querySelectorAll([furniture, ...hides].join(", "))) gone.remove();
    }

    element.replaceChildren(fragment);
  }, [layer, svg, outline]);

  return (
    <div
      ref={host}
      className="atlas-layer absolute inset-0"
      data-layer={outline ? "outline" : layer.id}
    />
  );
}

type Focus = { layer: string; part: string } | null;

function Stack({ ids, focus, onClear }: { ids: string[]; focus: Focus; onClear: () => void }) {
  const ordered = stackOrder.filter((id) => ids.includes(id));
  const figures = useFigures(["skeleton", ...ordered]);
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const outline = figures.get("skeleton");
  const base = byId("skeleton");
  const ready = ordered.every((id) => figures.has(id));

  useEffect(() => {
    const host = canvas.current;
    const view = frame.current;

    if (!host || !view || !ready) return;

    for (const lit of host.querySelectorAll(".lit")) lit.classList.remove("lit");

    const targets = focus
      ? [
          ...host.querySelectorAll(
            `[data-layer="${CSS.escape(focus.layer)}"] [data-part="${CSS.escape(focus.part)}"]`,
          ),
        ]
      : [];

    host.classList.toggle("focused", targets.length > 0);

    if (targets.length === 0) {
      host.style.transform = "translate(0px, 0px) scale(1)";

      return;
    }

    // Measured mid-move, so undo whatever zoom is on screen right now.
    const outer = host.getBoundingClientRect();
    const zoom = outer.width / host.offsetWidth;
    const boxes = targets.map((target) => target.getBoundingClientRect());
    const left = (Math.min(...boxes.map((box) => box.left)) - outer.left) / zoom;
    const right = (Math.max(...boxes.map((box) => box.right)) - outer.left) / zoom;
    const top = (Math.min(...boxes.map((box) => box.top)) - outer.top) / zoom;
    const bottom = (Math.max(...boxes.map((box) => box.bottom)) - outer.top) / zoom;
    const width = view.clientWidth;
    const height = view.clientHeight;

    const next = between(
      Math.min(width / ((right - left) * 2.2), height / ((bottom - top) * 2.2)),
      1,
      3,
    );

    const x = between(width / 2 - (next * (left + right)) / 2, width - next * width, 0);
    const y = between(height / 2 - (next * (top + bottom)) / 2, height - next * height, 0);

    for (const target of targets) target.classList.add("lit");

    host.style.transform = `translate(${x}px, ${y}px) scale(${next})`;
  }, [focus, ready, ordered.join(" ")]);

  return (
    <div ref={frame} className="h-full w-full overflow-hidden" onClick={onClear}>
      <div ref={canvas} className="drawing atlas-stack relative h-full w-full">
        {base && outline && <StackedLayer layer={base} svg={outline} outline />}
        {ordered.map((id) => {
          const layer = byId(id);
          const svg = figures.get(id);

          return layer && svg ? (
            <StackedLayer key={id} layer={layer} svg={svg} outline={false} />
          ) : null;
        })}
      </div>
    </div>
  );
}

/** A photo layer: the photo laid under its drawing's labels, in the drawing's own frame. */
function withPhoto(svg: string, layer: AtlasLayer) {
  const url = layer.photo ? layerPhoto(layer.photo) : undefined;
  const [x, y, width, height] = layer.viewBox;

  if (!url) return svg;

  const image = `<image href="${url}" x="${x}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="none"/>`;

  return svg.replace(/(<rect[^>]*data-role="background"[^>]*\/>)/, `$1${image}`);
}

function Single({ id, focus }: { id: string; focus: Focus }) {
  const figures = useFigures([id]);
  const layer = byId(id);
  const svg = figures.get(id);

  if (!layer || !svg)
    return <p className="animate-pulse p-6 text-sm text-muted-foreground">Loading…</p>;

  return (
    <div className={`h-full w-full ${layer.photo ? "atlas-photo" : ""}`}>
      <Figure
        svg={layer.photo ? withPhoto(svg, layer) : svg}
        focus={focus?.layer === id ? [focus.part] : []}
      />
    </div>
  );
}

function Chip({
  label,
  on,
  tint,
  onClick,
}: {
  label: string;
  on: boolean;
  tint?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm ${
        on
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border text-muted-foreground"
      }`}
      onClick={onClick}
    >
      {tint && <span className="size-2.5 rounded-full" style={{ background: tint }} />}
      {label}
    </button>
  );
}

const stackable = atlasLayers.filter((layer) => layer.stack);

export function Atlas() {
  const [mode, setMode] = useState<"stack" | "single">("stack");
  // The version shown may not have every layer (v2 has no organs or vessels).

  const [stacked, setStacked] = useState<string[]>(() =>
    ["skeleton", "organs", "circulatory"].filter((id) => byId(id)),
  );

  const [single, setSingle] = useState("skeleton");
  const [focus, setFocus] = useState<Focus>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const shown = mode === "stack" ? stackOrder.filter((id) => stacked.includes(id)) : [single];
  const singleLayer = byId(single);

  function toggle(id: string) {
    setFocus(null);
    setStacked((before) =>
      before.includes(id) ? before.filter((each) => each !== id) : [...before, id],
    );
  }

  function pick(layer: string, part: string) {
    setFocus((before) =>
      before?.layer === layer && before.part === part ? null : { layer, part },
    );
    // The part list runs below the picture: bring the picture back to see the zoom.
    stageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="mx-auto min-h-dvh max-w-md px-4 pb-10 pt-4">
      <header className="mb-3">
        <h1 className="text-lg font-semibold">Body atlas</h1>
        <p className="text-xs text-muted-foreground">
          {fromRenders
            ? "Drawn by F13 Espresso, tile by tile, from renders of a 3D anatomy dataset. Dashed frames mark tiles not checked against it."
            : `Drawn by F13 Espresso on ${atlasGeneratedAt.slice(0, 10)}. A teaching diagram, not to scale.`}
        </p>
        <AtlasCredit />
      </header>

      <div className="mb-3 grid grid-cols-2 rounded-full bg-muted p-1 text-sm">
        {(
          [
            ["stack", "Layers"],
            ["single", "One at a time"],
          ] as const
        ).map(([each, label]) => (
          <button
            key={each}
            type="button"
            className={`rounded-full py-1.5 ${mode === each ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
            onClick={() => {
              setFocus(null);
              setMode(each);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <div
        ref={stageRef}
        className="h-[62dvh] max-h-[560px] min-h-[380px] scroll-mt-3 overflow-hidden rounded-xl bg-white"
      >
        {mode === "stack" ? (
          <Stack ids={stacked} focus={focus} onClear={() => setFocus(null)} />
        ) : (
          <Single id={single} focus={focus} />
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {mode === "stack"
          ? stackable.map((layer) => (
              <Chip
                key={layer.id}
                label={layer.name}
                on={stacked.includes(layer.id)}
                tint={tints.get(layer.id)}
                onClick={() => toggle(layer.id)}
              />
            ))
          : atlasLayers.map((layer) => (
              <Chip
                key={layer.id}
                label={layer.name}
                on={single === layer.id}
                onClick={() => {
                  setFocus(null);
                  setSingle(layer.id);
                }}
              />
            ))}
      </div>

      {mode === "single" && singleLayer && (
        <p className="mt-3 text-sm text-muted-foreground">
          {singleLayer.description}{" "}
          <span className="text-muted-foreground">{singleLayer.note}</span>
        </p>
      )}

      <section className="mt-4 space-y-3">
        {shown.map((id) => {
          const layer = byId(id);

          if (!layer) return null;

          const parts = layer.parts.filter(
            (part) => mode === "single" || !layer.stackHides.includes(part.id),
          );

          return (
            <div key={id}>
              <h2 className="mb-1.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {mode === "stack" && (
                  <span className="size-2 rounded-full" style={{ background: tints.get(id) }} />
                )}
                {layer.name}
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {parts.map((part) => (
                  <button
                    key={part.id}
                    type="button"
                    className={`rounded-full px-3 py-1 text-sm ${
                      focus?.layer === id && focus.part === part.id
                        ? "bg-primary text-primary-foreground"
                        : part.context
                          ? "bg-muted text-muted-foreground"
                          : "bg-secondary text-secondary-foreground"
                    }`}
                    onClick={() => pick(id, part.id)}
                  >
                    {part.name}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
