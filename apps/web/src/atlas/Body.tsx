import DOMPurify from "dompurify";
import { useEffect, useRef, useState } from "react";
import { atlasFrame, atlasLayers, layerSvg, organLayerIds } from "./manifest.ts";

/**
 * One atlas layer drawn plainly on the shared body frame, for pictures the app
 * puts things on (the patient's pins). Any layer whose figure is fitted to
 * `atlasFrame` (through its `scale`) lines up with every other, so a redrawn
 * layer with the same frame needs no change here.
 */

/** The skeleton's body outline: x, y, width, height. Pins are 0 to 1 across it. */
export const bodyFrame = {
  x: atlasFrame[0] ?? 0,
  y: atlasFrame[1] ?? 0,
  width: atlasFrame[2] ?? 1,
  height: atlasFrame[3] ?? 1,
};

const margin = 10;

/** What the picture shows: the frame with a little room around it. */
export const bodyStage = {
  x: bodyFrame.x - margin,
  y: bodyFrame.y - margin,
  width: bodyFrame.width + margin * 2,
  height: bodyFrame.height + margin * 2,
};

export const bodyStageViewBox = [bodyStage.x, bodyStage.y, bodyStage.width, bodyStage.height].join(
  " ",
);

/**
 * Labels, leader lines, title and background: the patient sees the body only. The dashed
 * frames round unchecked tiles (v2) are for /dev/atlas and the layer's note, not the pin screen.
 */
const furniture =
  '[data-part="key"], [data-labels], [data-label], [data-role="title"], [data-role="label"], [data-role="leader"], [data-role="background"], [data-role="unchecked"], title, desc';

const drawn = "path, polygon, polyline, line, circle, ellipse, rect";

const loaded = new Map<string, Promise<string>>();

function load(id: string) {
  const known = loaded.get(id);

  if (known) return known;

  const loading = layerSvg(id);

  loaded.set(id, loading);

  return loading;
}

/** What drawing a layer on the frame needs: its fit and its named parts. */
export type BodyLayer = { id: string; scale: number | null; parts: { id: string; name: string }[] };

/**
 * The v2 layers, then the clinic's organ layers: drawn on the frame itself (scale 1), their
 * parts read from the figure (`data-part`, `data-name`) once it is drawn, so their names load
 * with the figure and not with the page.
 */
const bodyLayers = new Map<string, BodyLayer>([
  ...atlasLayers.map((layer): [string, BodyLayer] => [layer.id, layer]),
  ...organLayerIds.map((id): [string, BodyLayer] => [id, { id, scale: 1, parts: [] }]),
]);

function learnParts(id: string, picture: Element) {
  const layer = bodyLayers.get(id);

  if (!layer || !organLayerIds.includes(id) || layer.parts.length > 0) return;

  const parts = new Map<string, string>();

  for (const group of picture.querySelectorAll("[data-part][data-name]")) {
    const part = group.getAttribute("data-part");
    const name = group.getAttribute("data-name");

    if (part && name) parts.set(part, name);
  }

  bodyLayers.set(id, { ...layer, parts: [...parts].map(([part, name]) => ({ id: part, name })) });
}

export function atlasLayer(id: string): BodyLayer | undefined {
  return bodyLayers.get(id);
}

/** The layer's name for a part id, or undefined when the layer doesn't name it. */
export function partName(layerId: string | null, partId: string | null): string | undefined {
  if (!layerId || !partId) return undefined;

  return atlasLayer(layerId)?.parts.find((part) => part.id === partId)?.name;
}

/** The figure of one layer, without labels, fitted to `bodyStage`. Fills its parent. */
export function BodyFigure({
  layerId,
  onDrawn,
}: {
  layerId: string;
  /** Told the layer id once its figure is in the page, so its geometry can be asked. */
  onDrawn?: (layerId: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const onDrawnRef = useRef(onDrawn);

  onDrawnRef.current = onDrawn;
  const [svg, setSvg] = useState<{ id: string; text: string }>();
  const layer = atlasLayer(layerId);

  useEffect(() => {
    let current = true;

    void load(layerId).then((text) => {
      if (current) setSvg({ id: layerId, text });
    });

    return () => {
      current = false;
    };
  }, [layerId]);

  useEffect(() => {
    const element = host.current;

    if (!element || !layer || svg?.id !== layer.id) return;

    const scale = layer.scale ?? 1;

    const fragment = DOMPurify.sanitize(svg.text, {
      USE_PROFILES: { svg: true, svgFilters: true },
      RETURN_DOM_FRAGMENT: true,
    });

    const picture = fragment.querySelector("svg");

    if (!picture) return;

    picture.setAttribute(
      "viewBox",
      [bodyStage.x, bodyStage.y, bodyStage.width, bodyStage.height]
        .map((value) => value * scale)
        .join(" "),
    );
    picture.removeAttribute("width");
    picture.removeAttribute("height");
    picture.setAttribute("class", "h-full w-full");

    for (const gone of picture.querySelectorAll(furniture)) gone.remove();

    learnParts(layer.id, picture);

    element.replaceChildren(fragment);
    onDrawnRef.current?.(layer.id);
  }, [layer, svg]);

  return <div ref={host} className="absolute inset-0" data-body-layer={layerId} />;
}

/**
 * The layer's named part under a screen point, else the nearest one within
 * `reach` pixels; undefined when none is close. Only ids the manifest names count.
 */
export function partAt(
  layerId: string,
  clientX: number,
  clientY: number,
  reach = 28,
): string | undefined {
  const layer = atlasLayer(layerId);
  const host = document.querySelector(`[data-body-layer="${CSS.escape(layerId)}"]`);

  if (!layer || !host) return undefined;

  const named = new Set(layer.parts.map((part) => part.id));

  for (const element of document.elementsFromPoint(clientX, clientY)) {
    const part = element.closest("[data-part]")?.getAttribute("data-part");

    if (part && named.has(part) && host.contains(element)) return part;
  }

  // Measure single drawn marks, not groups: one group can hold both arms, and its
  // box then covers the belly. Among boxes that hold the point, the smallest wins.
  let best: { part: string; distance: number; area: number } | undefined;

  for (const element of host.querySelectorAll(`[data-part] :is(${drawn})`)) {
    const part = element.closest("[data-part]")?.getAttribute("data-part");

    if (!part || !named.has(part)) continue;

    const box = element.getBoundingClientRect();
    const dx = Math.max(box.left - clientX, 0, clientX - box.right);
    const dy = Math.max(box.top - clientY, 0, clientY - box.bottom);
    const distance = Math.hypot(dx, dy);
    const area = box.width * box.height;

    const closer =
      !best || distance < best.distance || (distance === best.distance && area < best.area);

    if (distance <= reach && closer) best = { part, distance, area };
  }

  return best?.part;
}

/** How far round a pin's centre `partsUnder` also looks, in frame units (a fingertip's slack). */
const pinReach = 1.2;

/** A pin's centre and a ring round it, 0 to 1 on the frame, for `partsUnder`. */
export function pinPoints(x: number, y: number) {
  const ring = Array.from({ length: 8 }, (_unused, index) => {
    const angle = (index / 8) * Math.PI * 2;

    return {
      x: x + (Math.cos(angle) * pinReach) / bodyFrame.width,
      y: y + (Math.sin(angle) * pinReach) / bodyFrame.height,
    };
  });

  return [{ x, y }, ...ring];
}

export function onBody(layerId: string, x: number, y: number) {
  const layer = atlasLayer(layerId);

  const outline = document.querySelector<SVGGeometryElement>(
    `[data-body-layer="${CSS.escape(layerId)}"] [data-part="body"] path`,
  );

  if (!layer || !outline) return true;

  const scale = layer.scale ?? 1;

  return pinPoints(x, y).some((point) => {
    const at = stagePoint(point.x, point.y);

    return outline.isPointInFill(new DOMPoint(at.x * scale, at.y * scale));
  });
}

/**
 * The named parts of a drawn layer under some points (0 to 1 on the frame), most
 * points first, the topmost drawing first on a tie. Asks the geometry the page
 * shows (`isPointInFill`), so the layer must be drawn by a `BodyFigure`; empty otherwise.
 */
export function partsUnder(layerId: string, points: readonly { x: number; y: number }[]) {
  const layer = atlasLayer(layerId);
  const picture = document.querySelector(`[data-body-layer="${CSS.escape(layerId)}"] svg`);

  if (!layer || !picture) return [];

  const named = new Set(layer.parts.map((part) => part.id));
  const scale = layer.scale ?? 1;
  const counts = new Map<string, number>();

  // Last drawn is on top, so ask the paths from the top down.
  const paths = [...picture.querySelectorAll<SVGGeometryElement>("[data-part] path")].toReversed();

  for (const point of points) {
    const at = stagePoint(point.x, point.y);
    const probe = new DOMPoint(at.x * scale, at.y * scale);
    const hit = new Set<string>();

    for (const path of paths) {
      const part = path.closest("[data-part]")?.getAttribute("data-part");

      if (part && named.has(part) && !hit.has(part) && path.isPointInFill(probe)) hit.add(part);
    }

    for (const part of hit) counts.set(part, (counts.get(part) ?? 0) + 1);
  }

  return [...counts]
    .toSorted((first, second) => second[1] - first[1])
    .map(([part, count]) => ({ part, share: count / Math.max(1, points.length) }));
}

/**
 * A screen point as 0 to 1 on the body frame, read from an element that shows
 * `bodyStage` with the default `xMidYMid meet` fit (CSS zoom included).
 */
export function framePoint(stage: Element, clientX: number, clientY: number) {
  const box = stage.getBoundingClientRect();
  const fit = Math.min(box.width / bodyStage.width, box.height / bodyStage.height);
  const left = box.left + (box.width - bodyStage.width * fit) / 2;
  const top = box.top + (box.height - bodyStage.height * fit) / 2;
  const x = bodyStage.x + (clientX - left) / fit;
  const y = bodyStage.y + (clientY - top) / fit;

  return { x: (x - bodyFrame.x) / bodyFrame.width, y: (y - bodyFrame.y) / bodyFrame.height };
}

/** A 0 to 1 frame position in `bodyStage` coordinates, for drawing on the picture. */
export function stagePoint(x: number, y: number) {
  return { x: bodyFrame.x + x * bodyFrame.width, y: bodyFrame.y + y * bodyFrame.height };
}
