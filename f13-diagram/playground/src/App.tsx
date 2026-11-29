import { useEffect, useMemo, useRef, useState } from "react";
import type { AtlasNode, Manifest, View } from "./format.ts";
import { type Lang, type Pin, type Stats, type Stroke, type Under, Viewer } from "./viewer.ts";

type Bilingual = { en: string; de: string };

/** English and German names, by id (system, depth layer, level, sample mark). */
function nameTable(table: { [id: string]: Bilingual }): Map<string, Bilingual> {
  return new Map(Object.entries(table));
}

declare global {
  interface Window {
    __atlas?: Viewer;
  }
}

const systemNames = nameTable({
  skeleton: { en: "Skeleton", de: "Skelett" },
  muscles: { en: "Muscles", de: "Muskeln" },
  organs: { en: "Organs", de: "Organe" },
  vessels: { en: "Vessels", de: "Gefäße" },
  nerves: { en: "Nerves", de: "Nerven" },
  "muscles-layer-1": { en: "Muscles, layer 1", de: "Muskeln, Schicht 1" },
  "muscles-layer-2": { en: "Muscles, layer 2", de: "Muskeln, Schicht 2" },
  "muscles-layer-3": { en: "Muscles, layer 3", de: "Muskeln, Schicht 3" },
  "organs-deep": { en: "Organs, deep", de: "Organe, tief" },
});

/** Where each depth layer exists (merge pass; right side only for the muscle peels). */
const depthNotes = nameTable({
  "muscles-layer-1": {
    en: "surface peel: right shoulder, hip, knee; lower back",
    de: "oberste Schicht: rechte Schulter, Hüfte, Knie; unterer Rücken",
  },
  "muscles-layer-2": {
    en: "next peel: right hip and knee; from behind also right shoulder and lower back",
    de: "nächste Schicht: rechte Hüfte und Knie; von hinten auch rechte Schulter und unterer Rücken",
  },
  "organs-deep": {
    en: "front only: what lies behind heart, liver, stomach and gut",
    de: "nur vorne: was hinter Herz, Leber, Magen und Darm liegt",
  },
});

const levelNames = nameTable({
  body: { en: "Body", de: "Körper" },
  system: { en: "System", de: "System" },
  group: { en: "Group", de: "Gruppe" },
  part: { en: "Part", de: "Teil" },
  "sub-part": { en: "Sub-part", de: "Unterteil" },
  detail: { en: "Detail", de: "Detail" },
});

/** Sample pins as the app stores them: 0 to 1 on the frame. */
// Placed on the 3D-pose body (BodyParts3D, the body every figure here is drawn on).
const samplePins: Pin[] = [
  {
    id: "pin-knee",
    view: "front",
    x: +((-21 + 101.2) / 202.4).toFixed(4),
    y: +(364 / 481.2).toFixed(4),
  },
  {
    id: "pin-abdomen",
    view: "front",
    x: +((-9 + 101.2) / 202.4).toFixed(4),
    y: +(160 / 481.2).toFixed(4),
  },
  { id: "pin-back", view: "back", x: 0.5, y: +(205 / 481.2).toFixed(4) },
];

const toUnit = (x: number, y: number): [number, number] => [
  +((x + 101.2) / 202.4).toFixed(4),
  +(y / 481.2).toFixed(4),
];

/** Sample freehand lines, stored like the app's strokes: points 0 to 1 on the frame. */
const sampleStrokes: Stroke[] = [
  // Across the right wrist of the 3D-pose body (radius to capitate).
  {
    id: "line-wrist",
    view: "front",
    points: [
      [-76, 227],
      [-74.8, 230.5],
      [-73.4, 233.8],
      [-72.4, 236.4],
      [-71.6, 239],
    ].map(([x, y]) => toUnit(x, y)),
  },
  {
    id: "line-knee",
    view: "front",
    points: [
      [-22, 353],
      [-19, 357],
      [-17, 361],
      [-16.5, 366],
      [-18, 371],
    ].map(([x, y]) => toUnit(x, y)),
  },
];

const markNames = nameTable({
  "pin-knee": { en: "Pin on the right knee", de: "Pin am rechten Knie" },
  "pin-abdomen": { en: "Pin on the upper abdomen", de: "Pin am Oberbauch" },
  "pin-back": { en: "Pin on the lower back", de: "Pin am unteren Rücken" },
  "line-wrist": { en: "Line at the right wrist", de: "Linie am rechten Handgelenk" },
  "line-knee": { en: "Line at the right knee", de: "Linie am rechten Knie" },
});

/** `?debug=1` shows the zoom, level and shape counts at the bottom (a development aid). */
const debug = new URLSearchParams(location.search).get("debug") === "1";

export function App({ manifest }: { manifest: Manifest }) {
  const host = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const readout = useRef<HTMLDivElement>(null);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [view, setView] = useState<View>("front");
  const [lang, setLang] = useState<Lang>(() => (navigator.language.startsWith("de") ? "de" : "en"));
  // First view: body surface (always drawn) and skeleton; the other systems are one tap away.
  const [systems, setSystems] = useState(() => new Set(["skeleton"]));
  const [depthOpen, setDepthOpen] = useState(false);

  // Names on the picture can be switched off (remembered per browser); taps and "under the mark" still name parts.
  const [labelsOn, setLabelsOn] = useState(() => {
    try {
      return localStorage.getItem("atlas.labels") !== "off";
    } catch {
      return true;
    }
  });

  const toggleLabels = () => {
    const next = !labelsOn;
    setLabelsOn(next);

    try {
      localStorage.setItem("atlas.labels", next ? "on" : "off");
    } catch {
      // private window: the choice just isn't remembered
    }
  };

  const [selected, setSelected] = useState<string | null>(null);
  const [region, setRegion] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);

  const [mark, setMark] = useState<{ id: string; under: Under[] | null; over?: Under[] } | null>(
    null,
  );

  const nodes = useMemo(() => new Map(manifest.nodes.map((n) => [n.id, n])), [manifest]);

  useEffect(() => {
    if (!host.current) return;
    const params = new URLSearchParams(location.search);
    const v = new Viewer(host.current, manifest);

    if (params.get("systems")) {
      const s = new Set((params.get("systems") ?? "").split(","));
      setSystems(s);
      v.setSystems(s);
    }

    v.setPins(samplePins);
    v.setStrokes(sampleStrokes);
    v.onMark = (id) => {
      setSelected(null);
      setMark({ id, under: null });
    };

    v.onSelect = (id) => {
      setMark(null);
      setSelected(id);
    };

    v.onRegion = (on) => setRegion(on);
    v.onStats = (s: Stats) => {
      if (!readout.current) return;
      readout.current.textContent =
        `z ${s.z.toFixed(2)} ×${s.ratio.toFixed(1)} ${s.level} · ${s.elements} shapes · ${s.labels} labels` +
        (s.fps ? ` · ${Math.round(s.fps)}fps` : "");
    };

    // The drives and the browser console reach the viewer here.
    window.__atlas = v;
    setViewer(v);
  }, [manifest]);

  useEffect(() => viewer?.setLang(lang), [viewer, lang]);
  useEffect(() => viewer?.setView(view), [viewer, view]);
  useEffect(() => {
    viewer?.setSystems(systems);
  }, [viewer, systems]);
  useEffect(() => viewer?.select(selected), [viewer, selected]);

  // What lies under the open mark, for the systems switched on.
  const markId = mark?.id;
  useEffect(() => {
    if (!viewer || !markId) return;
    let live = true;
    void Promise.all([viewer.under(markId), viewer.over(markId)]).then(([under, over]) => {
      if (live) setMark({ id: markId, under, over });
    });

    return () => {
      live = false;
    };
  }, [viewer, markId, systems]);

  // Tell the viewer which part of the screen is free of controls and the card.
  useEffect(() => {
    if (!viewer) return;

    const update = () => {
      const t = top.current?.getBoundingClientRect().height ?? 0;
      const c = card.current?.getBoundingClientRect();
      const wide = window.innerWidth >= 760;
      viewer.setInsets({
        top: t,
        bottom: c && !wide ? c.height + 12 : 34,
        left: 0,
        right: c && wide ? c.width + 24 : 56,
      });
    };

    update();
    const ro = new ResizeObserver(update);

    if (top.current) ro.observe(top.current);

    if (card.current) ro.observe(card.current);
    window.addEventListener("resize", update);

    return () => {
      ro.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [viewer, selected, mark]);

  const node = selected ? nodes.get(selected) : undefined;

  const hasView = (s: string, v: View) =>
    Object.values(manifest.files).some((f) => f.system === s && f.view === v);

  const stale = (s: string) =>
    Object.values(manifest.files).some((f) => f.system === s && f.stale) &&
    !Object.values(manifest.files).some((f) => f.system === s && !f.stale);

  const toggle = (s: string) => {
    const next = new Set(systems);

    if (next.has(s)) next.delete(s);
    else next.add(s);
    setSystems(next);
  };

  return (
    <div className={`app ${labelsOn ? "" : "labels-off"}`}>
      <div ref={host} className="viewport" data-testid="viewport" />

      <div ref={top} className="topbar" data-ui>
        <div className="row">
          <div className="title">
            Atlas zoom <span className="muted">prototype · 3D pose, drawn by F13</span>
          </div>
          <div className="seg" role="group" aria-label="View">
            {(["front", "back"] as const).map((v) => (
              <button
                key={v}
                type="button"
                className={view === v ? "on" : ""}
                onClick={() => setView(v)}
                data-testid={`view-${v}`}
              >
                {v === "front"
                  ? lang === "de"
                    ? "Vorne"
                    : "Front"
                  : lang === "de"
                    ? "Hinten"
                    : "Back"}
              </button>
            ))}
          </div>
          <div className="seg" role="group" aria-label="Language">
            {(["en", "de"] as const).map((l) => (
              <button
                key={l}
                type="button"
                className={lang === l ? "on" : ""}
                onClick={() => setLang(l)}
              >
                {l.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        <div className="chips" data-testid="chips">
          {manifest.systems
            .filter(
              (s) =>
                !(manifest.depthSystems ?? []).includes(s) &&
                (s !== "vessels" || systems.has("vessels")),
            )
            .map((s) => {
              const disabled = !hasView(s, view);

              return (
                <button
                  key={s}
                  type="button"
                  className={`chip sys-${s} ${systems.has(s) ? "on" : ""}`}
                  disabled={disabled}
                  title={
                    disabled
                      ? "No drawing for this view"
                      : stale(s)
                        ? "Old drawing (v1), not aligned with this body"
                        : undefined
                  }
                  onClick={() => toggle(s)}
                  data-testid={`system-${s}`}
                >
                  <span className="swatch" />
                  {systemNames.get(s)?.[lang] ?? s}
                  {stale(s) && <span className="old">{lang === "de" ? "alt" : "old"}</span>}
                </button>
              );
            })}
          <button
            type="button"
            className={`chip labels ${labelsOn ? "on" : ""}`}
            aria-pressed={labelsOn}
            onClick={toggleLabels}
            data-testid="labels-toggle"
          >
            {lang === "de" ? "Namen" : "Labels"}
          </button>
          {(manifest.depthSystems ?? []).length > 0 && (
            <button
              type="button"
              className={`chip depth ${[...systems].some((x) => (manifest.depthSystems ?? []).includes(x)) ? "on" : ""}`}
              aria-expanded={depthOpen}
              onClick={() => setDepthOpen(!depthOpen)}
              data-testid="depth"
            >
              {lang === "de" ? "Tiefe" : "Depth"}
              {[...systems].filter((x) => (manifest.depthSystems ?? []).includes(x)).length > 0 && (
                <span className="count">
                  {[...systems].filter((x) => (manifest.depthSystems ?? []).includes(x)).length}
                </span>
              )}
              <span className="caret">{depthOpen ? "▴" : "▾"}</span>
            </button>
          )}
        </div>
        {depthOpen && (
          <div className="depth-panel" data-testid="depth-panel">
            {(manifest.depthSystems ?? []).map((s) => {
              const disabled = !hasView(s, view);

              return (
                <button
                  key={s}
                  type="button"
                  className={`depth-row sys-${s} ${systems.has(s) ? "on" : ""}`}
                  disabled={disabled}
                  onClick={() => toggle(s)}
                  data-testid={`system-${s}`}
                >
                  <span className="swatch" />
                  <span>
                    <span className="depth-name">{systemNames.get(s)?.[lang] ?? s}</span>
                    <span className="depth-note">
                      {disabled
                        ? lang === "de"
                          ? "keine Zeichnung für diese Ansicht"
                          : "no drawing for this view"
                        : depthNotes.get(s)?.[lang]}
                    </span>
                  </span>
                </button>
              );
            })}
            <div className="depth-caveat">
              {lang === "de"
                ? "Schichten einer Ansicht, wie man sie abträgt, keine Lehrbuchschichten."
                : "Peels of one view, as each layer is taken away; not textbook layers."}
            </div>
          </div>
        )}
        {region && (
          <div className="placeholder-pill" data-testid="placeholder-pill">
            {lang === "de"
              ? "Knie-Detail ist ein Platzhalter, keine Anatomie"
              : "Knee detail is a placeholder, not anatomy"}
          </div>
        )}
        {[...systems].some((x) => stale(x)) && (
          <div className="placeholder-pill" data-testid="stale-pill">
            {[...systems]
              .flatMap((x) => (stale(x) ? [systemNames.get(x)?.[lang] ?? x] : []))
              .join(", ")}
            :{" "}
            {lang === "de"
              ? "alte Zeichnung (v1), nicht auf diesen Körper ausgerichtet"
              : "old drawing (v1), not aligned with this body"}
          </div>
        )}
        <button
          type="button"
          className={`sources-line muted small${sourcesOpen ? " open" : ""}`}
          data-testid="sources"
          onClick={() => setSourcesOpen(!sourcesOpen)}
        >
          {sourcesOpen ? (
            <>
              {(manifest.sources ?? []).join(" · ")}.{" "}
              {lang === "de"
                ? "Gestrichelter Rahmen: ungeprüft (nicht jede Struktur zugeordnet); gestrichelte Formen: keiner Struktur zugeordnet."
                : "Dashed frame: unchecked (not every structure matched); dashed shapes: matched to no structure."}{" "}
              <span data-testid="not-in-data">
                {lang === "de"
                  ? "Nerven, Lymphgefäße und Lungengewebe sind nicht in den Quelldaten, daher werden sie nicht gezeigt."
                  : "Nerves, lymphatics and lung tissue are not in the source data, so they are not shown."}
              </span>{" "}
              {lang === "de"
                ? "Lebersegmente sind gezeichnet, aber nicht beschriftet: ihre Lage in den Daten wirkt falsch."
                : "Liver segments are drawn but not labelled: their layout in the data looks wrong."}
            </>
          ) : (
            <>
              BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0
              International ·{" "}
              {lang === "de"
                ? "gezeichnet von F13 · gestrichelt: ungeprüft · mehr"
                : "drawn by F13 · dashed: unchecked · more"}
            </>
          )}
        </button>
      </div>

      <div className="zoom" data-ui>
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => {
            if (viewer) {
              viewer.userMoved = true;
              viewer.zoomBy(1.8);
            }
          }}
          data-testid="zoom-in"
        >
          +
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => {
            if (viewer) {
              viewer.userMoved = true;
              viewer.zoomBy(1 / 1.8);
            }
          }}
          data-testid="zoom-out"
        >
          −
        </button>
        <button
          type="button"
          aria-label="Whole body"
          onClick={() => viewer?.fit()}
          data-testid="zoom-fit"
        >
          ⤢
        </button>
      </div>

      {debug && <div ref={readout} className="readout" data-ui data-testid="readout" />}

      {mark && !node && (
        <div ref={card} className="card" data-ui data-testid="mark-card">
          <div className="card-head">
            <div>
              <div className="card-name">{markNames.get(mark.id)?.[lang] ?? mark.id}</div>
              <div className="muted small">
                {lang === "de"
                  ? "Ort der Markierung, kein Befund"
                  : "Location of the mark, not a finding"}{" "}
                ·{" "}
                {[...systems]
                  .flatMap((s) => {
                    const name = systemNames.get(s)?.[lang];

                    return name ? [name] : [];
                  })
                  .join(", ")}
              </div>
            </div>
            <button
              type="button"
              className="close"
              aria-label="Close"
              onClick={() => setMark(null)}
            >
              ×
            </button>
          </div>
          {mark.over && mark.over.length > 0 && (
            <div className="over" data-testid="mark-over">
              {lang === "de" ? "Die Markierung liegt über: " : "The mark lies over: "}
              {mark.over.map((o) => nodes.get(o.id)?.name[lang] ?? o.id).join(", ")}
              {lang === "de"
                ? ". Darunter, an dieser Stelle gezeichnet:"
                : ". Drawn beneath it here:"}
            </div>
          )}
          {mark.under === null ? (
            <div className="muted small">…</div>
          ) : mark.under.length === 0 ? (
            <div className="muted small">
              {lang === "de" ? "Keine Struktur darunter." : "No structure under it."}
            </div>
          ) : (
            <ol className="under" data-testid="under-list">
              {mark.under.map((u) => {
                const n = nodes.get(u.id);

                return (
                  <li key={u.id}>
                    <button type="button" className="kid" onClick={() => setSelected(u.id)}>
                      {n?.name[lang] ?? u.id}
                      {n?.placeholder ? " *" : ""}
                      {u.unchecked ? (lang === "de" ? " (ungeprüft)" : " (unchecked)") : ""}
                    </button>
                    <span className="muted small"> {Math.round(u.share * 100)}%</span>
                  </li>
                );
              })}
            </ol>
          )}
          {mark.under?.some((u) => nodes.get(u.id)?.placeholder) && (
            <div className="warn">
              {lang === "de"
                ? "* aus der Platzhalter-Zeichnung, keine Anatomie."
                : "* from the placeholder drawing, not anatomy."}
            </div>
          )}
        </div>
      )}

      {node && (
        <Card
          boxRef={card}
          node={node}
          nodes={nodes}
          lang={lang}
          view={view}
          available={(id) => viewer?.available(id) ?? true}
          onSelect={(id) => setSelected(id)}
          onZoom={() => {
            if (viewer) {
              viewer.userMoved = true;
              viewer.zoomToNode(node.id);
            }
          }}
          onClose={() => setSelected(null)}
          manifest={manifest}
          systems={systems}
        />
      )}
    </div>
  );
}

type CardProps = {
  node: AtlasNode;
  nodes: Map<string, AtlasNode>;
  lang: Lang;
  view: View;
  available: (id: string) => boolean;
  onSelect: (id: string) => void;
  onZoom: () => void;
  onClose: () => void;
  boxRef: React.Ref<HTMLDivElement>;
  manifest: Manifest;
  systems: Set<string>;
};

function Card({
  node,
  nodes,
  lang,
  view,
  available,
  onSelect,
  onZoom,
  onClose,
  boxRef,
  manifest,
  systems,
}: CardProps) {
  // Anchors of drawings of the systems switched on (the deep layer's passing small intestine does not count when off).
  const anchorsOn = (n: AtlasNode) =>
    (n.views[view]?.anchors ?? []).filter(
      (a) => !a.file || systems.has(manifest.files[a.file]?.system ?? ""),
    );

  const path: AtlasNode[] = [];
  let n: AtlasNode | undefined = node;

  while (n) {
    path.unshift(n);
    n = n.parent ? nodes.get(n.parent) : undefined;
  }

  // Unlabelled parts (the liver's segments) are not offered as children either.
  const children = node.children
    .map((id) => nodes.get(id))
    .filter(
      (c): c is AtlasNode =>
        !!c &&
        !!c.views[view] &&
        available(c.id) &&
        !(
          c.system !== "body" &&
          (c.level === "part" || c.level === "sub-part") &&
          c.zoom.label === null
        ),
    );

  const other = lang === "en" ? "de" : "en";

  return (
    <div ref={boxRef} className="card" data-ui data-testid="card">
      <div className="card-head">
        <div>
          <div className="card-name">{node.name[lang]}</div>
          <div className="muted small">
            {node.name[other]} · {levelNames.get(node.level)?.[lang] ?? node.level}
            {node.ontology && (
              <>
                {" "}
                · {node.ontology.fma}
                {node.ontology.match === "broader" ? " (closest term)" : ""}
              </>
            )}
          </div>
        </div>
        <button type="button" className="close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      {anchorsOn(node).length > 0 && anchorsOn(node).every((a) => a.unchecked) && (
        <div className="warn" data-testid="card-unchecked">
          {lang === "de"
            ? "Ungeprüft: dieser Umriss hat die Prüfung in dieser Ansicht nicht bestanden."
            : "Unchecked: this outline did not pass the check in this view."}
        </div>
      )}
      {node.placeholder && (
        <div className="warn" data-testid="card-placeholder">
          {lang === "de"
            ? "Platzhalter: grob von Hand gezeichnet, keine echte Anatomie."
            : "Placeholder: drawn roughly by hand, not real anatomy."}
        </div>
      )}
      <div className="crumbs">
        {path.map((p, i) => (
          <span key={p.id}>
            {i > 0 && <span className="sep">›</span>}
            <button
              type="button"
              className={p.id === node.id ? "crumb on" : "crumb"}
              onClick={() => onSelect(p.id)}
            >
              {p.name[lang]}
            </button>
          </span>
        ))}
      </div>
      {children.length > 0 && (
        <div className="kids">
          {children.map((c) => (
            <button key={c.id} type="button" className="kid" onClick={() => onSelect(c.id)}>
              {c.name[lang]}
              {c.placeholder ? " *" : ""}
            </button>
          ))}
        </div>
      )}
      <button type="button" className="primary" onClick={onZoom} data-testid="zoom-to">
        {lang === "de" ? "Heranzoomen" : "Zoom to"}
      </button>
    </div>
  );
}
