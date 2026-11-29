import { useEffect, useRef } from "react";
import {
  eyeOutline,
  type FaceMode,
  follow,
  lids,
  outlinePath,
  type Turn,
  turnFor,
} from "./face.ts";
import type { Presence } from "./Presence.tsx";
import { usePageVisible, useReducedMotion } from "./screen.ts";

const faceMode: Record<Presence, FaceMode> = {
  // Typing, the face keeps glancing around while it waits for the next answer.
  resting: "waiting",
  waiting: "waiting",
  listening: "listening",
  thinking: "thinking",
  speaking: "speaking",
  held: "held",
  done: "still",
};

/** The drawing's units from the disc's centre to its edge. */
const reach = 50;

/**
 * What the face remembers across its states, so a change of state turns on from where it was
 * and its clock runs on (a blink at every change would make it twitch).
 */
type Memory = { turn: Turn; talk: number; started?: number };

/**
 * The assistant's face, in the voice dock and heading the conversation while
 * the patient types: a flat disc in the `--voice-ring`
 * tint with two eyes. The disc never changes. The eyes are painted on a ball
 * that turns behind the disc, and what is drawn is their true outline as seen
 * from the front (`face.ts`), so they narrow, bend and tilt as the ball
 * turns, and the circle reads as a sphere. The ball turns from glance to
 * glance while waiting, toward the bars while the patient speaks, up and
 * from side to side while the reply is fetched; while the agent talks it
 * faces the patient and the eyes grow taller with `speech` (the level of the
 * speech being played); held, the eyes are shut. Under reduced motion and
 * while the tab is hidden it stands still. Decorative: the status line beside
 * it says the same in words.
 */
export function AssistantFace({ presence, speech }: { presence: Presence; speech: () => number }) {
  const leftRef = useRef<SVGPathElement>(null);
  const rightRef = useRef<SVGPathElement>(null);
  const memory = useRef<Memory>({ turn: turnFor("still", 0), talk: 0 });
  const visible = usePageVisible();
  const reduced = useReducedMotion();
  const mode = faceMode[presence];
  const moving = !reduced && visible;

  useEffect(() => {
    const left = leftRef.current;
    const right = rightRef.current;

    if (!left || !right) return;

    return runFace({ left, right, kept: memory.current, mode, moving, speech });
  }, [mode, moving, speech]);

  return (
    <svg
      viewBox={`${-reach} ${-reach} ${reach * 2} ${reach * 2}`}
      className="size-14 shrink-0 text-voice-ring"
      data-testid="assistant-face"
      data-face={mode}
      aria-hidden="true"
    >
      <circle r={reach} fill="currentColor" />
      <path ref={leftRef} className="fill-background" />
      <path ref={rightRef} className="fill-background" />
    </svg>
  );
}

/** Turns the ball until the returned function is called: every frame while `moving`, else once. */
function runFace({
  left,
  right,
  kept,
  mode,
  moving,
  speech,
}: {
  left: SVGPathElement;
  right: SVGPathElement;
  kept: Memory;
  mode: FaceMode;
  moving: boolean;
  speech: () => number;
}) {
  const draw = (turn: Turn, talk: number) => {
    left.setAttribute("d", outlinePath(eyeOutline(turn, -1, talk), reach));
    right.setAttribute("d", outlinePath(eyeOutline(turn, 1, talk), reach));
  };

  if (!moving) {
    kept.turn = turnFor(mode, 0);
    kept.talk = 0;
    draw(kept.turn, 0);

    return undefined;
  }

  const started = kept.started ?? performance.now();
  let last = performance.now();
  let frame = 0;

  kept.started = started;

  const tick = (now: number) => {
    const seconds = (now - started) / 1000;
    const heard = mode === "speaking" ? speech() : 0;

    kept.turn = follow(kept.turn, turnFor(mode, seconds), (now - last) / 1000);
    // Up fast, down slower: a word shows as it is said and the eyes don't flutter.
    kept.talk += (heard - kept.talk) * (heard > kept.talk ? 0.5 : 0.15);
    last = now;
    draw({ ...kept.turn, open: kept.turn.open * lids(mode, seconds) }, kept.talk);
    frame = requestAnimationFrame(tick);
  };

  frame = requestAnimationFrame(tick);

  return () => cancelAnimationFrame(frame);
}
