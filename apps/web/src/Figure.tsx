import DOMPurify from "dompurify";
import { useEffect, useRef } from "react";

const drawable = "path, polygon, polyline, line, circle, ellipse, rect, text";

function between(value: number, low: number, high: number) {
  return Math.min(high, Math.max(low, value));
}

/**
 * The picture, cleaned and put in the page. Its shapes appear in the order
 * they were drawn; then the camera moves to whichever part `focus` names
 * (Espresso marks each part with `data-part` and its label with `data-label`).
 */
export function Figure({ svg, focus }: { svg: string; focus: readonly string[] }) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  // One string, so a new array with the same parts does not move the camera again.
  const aim = focus.join(" ");

  useEffect(() => {
    const host = canvas.current;

    if (!host) return;

    host.replaceChildren(
      DOMPurify.sanitize(svg, {
        USE_PROFILES: { svg: true, svgFilters: true },
        RETURN_DOM_FRAGMENT: true,
      }),
    );

    const marks = host.querySelectorAll<SVGElement>(drawable);
    const gap = Math.min(70, 1200 / Math.max(1, marks.length));

    marks.forEach((mark, position) => {
      mark.classList.add("draw-in");
      mark.style.animationDelay = `${Math.round(position * gap)}ms`;
    });
  }, [svg]);

  useEffect(() => {
    const host = canvas.current;
    const view = frame.current;

    if (!host || !view) return;

    for (const lit of host.querySelectorAll(".lit")) lit.classList.remove("lit");

    const targets = aim.split(" ").flatMap((part) => {
      const id = CSS.escape(part);

      return [...host.querySelectorAll(`[data-part="${id}"], [data-label="${id}"]`)];
    });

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
      Math.min(width / ((right - left) * 2.4), height / ((bottom - top) * 2.4)),
      1,
      3,
    );

    const x = between(width / 2 - (next * (left + right)) / 2, width - next * width, 0);
    const y = between(height / 2 - (next * (top + bottom)) / 2, height - next * height, 0);

    for (const target of targets) {
      target.classList.add("lit");
      target.parentElement?.closest("[data-part]")?.classList.add("lit");
    }

    host.style.transform = `translate(${x}px, ${y}px) scale(${next})`;
  }, [svg, aim]);

  return (
    <div ref={frame} className="h-full w-full overflow-hidden">
      <div ref={canvas} className="drawing h-full w-full p-3" />
    </div>
  );
}
