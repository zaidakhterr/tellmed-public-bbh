import { useEffect, useRef } from "react";
import { type BarsMode, barAt, barCount, bars, type Sample } from "./bars.ts";
import type { Presence } from "./Presence.tsx";
import { useInkTheme, usePageVisible, useReducedMotion } from "./screen.ts";

const barsMode: Record<Presence, BarsMode> = {
  resting: "still",
  waiting: "waiting",
  listening: "listening",
  thinking: "thinking",
  speaking: "speaking",
  held: "still",
  done: "still",
};

/** What the row remembers across its states, so a change of state eases from where it was. */
type Memory = { shown: number[]; history: Sample[]; heard: number };

/**
 * The voice dock's presence: a row of rounded bars as wide as its box, on one
 * canvas, in the `--voice-ring` tint: a short history of the sound, moving
 * left. While the patient may speak it takes `level` (the gated microphone
 * level, never the room), drawn strong; while the agent speaks it takes
 * `speech` (the level of the speech being played), drawn faint; a bump sweeps
 * it while the reply is fetched; held or done it is a dim row of dots. Under
 * reduced motion and while the tab is hidden it stands still.
 */
export function VoiceBars({
  presence,
  level,
  speech,
}: {
  presence: Presence;
  level: () => number;
  speech: () => number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const memory = useRef<Memory>({ shown: [], history: [], heard: 0 });
  const theme = useInkTheme();
  const visible = usePageVisible();
  const reduced = useReducedMotion();
  const mode = barsMode[presence];
  const moving = mode !== "still" && !reduced && visible;

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");

    if (!canvas || !context) return;

    // The tint comes from the class on the canvas; naming the theme here reads it again when
    // the theme changes.
    const tint = theme && getComputedStyle(canvas).color;

    return runBars({ canvas, context, kept: memory.current, tint, mode, moving, level, speech });
  }, [mode, moving, theme, level, speech]);

  return (
    <canvas ref={canvasRef} className="block h-14 w-full text-voice-ring" aria-hidden="true" />
  );
}

/** Draws the row until the returned function is called: every frame while `moving`, else once. */
function runBars({
  canvas,
  context,
  kept,
  tint,
  mode,
  moving,
  level,
  speech,
}: {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  kept: Memory;
  tint: string;
  mode: BarsMode;
  moving: boolean;
  level: () => number;
  speech: () => number;
}): () => void {
  let width = 0;
  let height = 0;
  let count = 0;
  let frame = 0;
  let last = performance.now();
  let sinceStep = 0;

  function fit() {
    const box = canvas.getBoundingClientRect();
    const ratio = Math.min(3, window.devicePixelRatio || 1);

    width = box.width;
    height = box.height;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    count = barCount(width);
  }

  function draw(now: number) {
    const elapsed = Math.min(100, now - last);
    const seconds = now / 1000;
    // A bar reaches its new height in about 60 ms; a static frame takes it at once.
    const ease = moving ? 1 - Math.exp(-elapsed / 60) : 1;
    const row = count * bars.width + (count - 1) * bars.gap;
    const left = (width - row) / 2 + bars.width / 2;

    last = now;
    context.clearRect(0, 0, width, height);
    context.strokeStyle = tint;
    context.lineWidth = bars.width;
    context.lineCap = "round";

    for (let index = 0; index < count; index += 1) {
      const bar = moving
        ? barAt(mode, index, count, seconds, kept.history)
        : { rise: 0, alpha: mode === "still" ? bars.dim : 1 };

      const before = kept.shown[index] ?? 0;
      const rise = before + (bar.rise - before) * ease;
      const reach = ((height - bars.width) * rise) / 2;
      const x = left + index * (bars.width + bars.gap);

      kept.shown[index] = rise;
      context.globalAlpha = bar.alpha;
      context.beginPath();
      // A hair of length, so a resting bar is still drawn, as a dot.
      context.moveTo(x, height / 2 - reach - 0.01);
      context.lineTo(x, height / 2 + reach + 0.01);
      context.stroke();
    }
  }

  function tick(now: number) {
    const who = mode === "speaking" ? "agent" : "patient";
    const heard = who === "agent" ? speech() : level();

    // Up at once, down a little slower: a word shows as it is said and a syllable's gap stays.
    kept.heard = heard > kept.heard ? heard : kept.heard + (heard - kept.heard) * 0.35;
    sinceStep += Math.min(100, now - last);

    while (sinceStep >= bars.stepMs) {
      sinceStep -= bars.stepMs;
      kept.history.unshift({ level: kept.heard, who });
    }

    kept.history.length = Math.min(kept.history.length, count);
    draw(now);
    frame = requestAnimationFrame(tick);
  }

  const resized = new ResizeObserver(() => {
    fit();

    if (!moving) draw(performance.now());
  });

  fit();
  resized.observe(canvas);

  if (moving) frame = requestAnimationFrame(tick);
  else {
    kept.history.length = 0;
    kept.heard = 0;
    draw(performance.now());
  }

  return () => {
    cancelAnimationFrame(frame);
    resized.disconnect();
  };
}
