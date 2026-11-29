import type { GateReading } from "./gate.ts";

/**
 * What the intake screen shows about the microphone, from the gate's readings
 * (about 12 a second): whether the patient's voice is heard right now, and
 * whether the room is too loud to tell them from it. It reports only changes,
 * so the screen renders a few times a turn, not a dozen times a second.
 *
 * Pure, with no browser imports: `activity.test.ts` runs it in Node.
 */

export const activityTiming = {
  /** The gate must say "loud" this long before the screen says so. */
  loudAfter: 1500,
  /** And must stop saying it this long before the line goes again. */
  quietAfter: 3000,
  /** A voiced reading keeps `voiced` on this long, so gaps between words don't flicker. */
  voicedHold: 600,
};

export type Activity = {
  /** The patient's voice is passing the gate now. */
  voiced: boolean;
  /** The room is about as loud as the patient (the gate's `loud` mode). */
  loud: boolean;
};

export const quiet: Activity = { voiced: false, loud: false };

export function createActivity() {
  const t = activityTiming;
  let current = quiet;
  let loudSince: number | undefined;
  let quietSince: number | undefined;
  let lastVoiced = Number.NEGATIVE_INFINITY;

  /** The activity after this reading at `now` (ms), or undefined when nothing changed. */
  function next(reading: GateReading, now: number): Activity | undefined {
    if (reading.open && reading.level > reading.threshold) lastVoiced = now;

    const voiced = now - lastVoiced <= t.voicedHold;
    let loud = current.loud;

    if (reading.mode === "loud") {
      quietSince = undefined;
      loudSince ??= now;

      if (now - loudSince >= t.loudAfter) loud = true;
    } else {
      loudSince = undefined;
      quietSince ??= now;

      if (now - quietSince >= t.quietAfter) loud = false;
    }

    if (voiced === current.voiced && loud === current.loud) return undefined;
    current = { voiced, loud };

    return current;
  }

  /** The microphone closed or paused: nothing is heard, and the room is unknown. */
  function reset(): Activity | undefined {
    loudSince = undefined;
    quietSince = undefined;
    lastVoiced = Number.NEGATIVE_INFINITY;

    if (!current.voiced && !current.loud) return undefined;
    current = quiet;

    return current;
  }

  return { next, reset };
}

/**
 * A level for the voice glow, 0 to 1, from one gated frame: silence (a closed
 * gate) is 0, a quiet voice about a third, a raised voice near 1.
 */
export function glowLevel(frame: Float32Array): number {
  let sum = 0;

  for (const sample of frame) sum += sample * sample;

  const db = 20 * Math.log10(Math.sqrt(sum / Math.max(1, frame.length)) + 1e-10);

  return Math.min(1, Math.max(0, (db + 58) / 40));
}
