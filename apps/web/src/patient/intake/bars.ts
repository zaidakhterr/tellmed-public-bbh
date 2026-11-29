/**
 * The maths of the voice dock's bars: a row of rounded bars, as wide as the
 * dock, that is a short history of the conversation's sound. The newest level
 * enters on the right and moves left, one bar per step. The patient's voice
 * (the level after the gate, so a room the gate keeps out stays flat) is drawn
 * strong, the agent's own speech faint, so the row shows who is speaking.
 */

/** What the bars do; `still` is a dim row of dots. */
export type BarsMode = "still" | "waiting" | "listening" | "thinking" | "speaking";

/** One step of the history: how loud it was, 0 to 1, and whose voice. */
export type Sample = { level: number; who: "patient" | "agent" };

/** One bar: `rise` 0 (a dot) to 1 (the full height), and its opacity. */
export type Bar = { rise: number; alpha: number };

export const bars = {
  /** A bar's width, and so a dot's size, in CSS pixels. */
  width: 6,
  gap: 6,
  /** The history moves one bar per step: the rate the voice level changes at. */
  stepMs: 80,
  /** Opacity of a dot at rest. */
  dim: 0.3,
  /** Opacity of a full bar, by whose voice it is. */
  strength: { patient: 1, agent: 0.5 },
  /** A level becomes a height by this much: a quiet patient still shows; speech is loud already. */
  gain: { patient: 1.25, agent: 1 },
};

/** How many bars fit the width; odd, so one stands in the middle. */
export function barCount(width: number): number {
  const fit = Math.max(1, Math.floor((width + bars.gap) / (bars.width + bars.gap)));

  return fit % 2 === 0 ? fit - 1 : fit;
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * One bar of the row at `seconds`. `history` is newest first, one sample per
 * `stepMs`; the last bar on the right shows the newest, each bar to its left
 * one step older.
 */
export function barAt(
  mode: BarsMode,
  index: number,
  count: number,
  seconds: number,
  history: readonly Sample[],
): Bar {
  if (mode === "still") return { rise: 0, alpha: bars.dim };

  const age = count - 1 - index;
  const sample = history[age];
  const rise = sample ? clamp(sample.level * bars.gain[sample.who]) : 0;
  const strength = sample ? bars.strength[sample.who] : bars.dim;
  // A dot is dim whoever spoke; a bar takes its voice's strength as it rises.
  const alpha = bars.dim + (strength - bars.dim) * clamp(rise * 4);

  if (mode === "thinking") {
    // A soft bump runs along the row and comes back, over whatever is still moving out.
    const sweep = (seconds * 0.55) % 2;
    const at = (sweep < 1 ? sweep : 2 - sweep) * (count - 1);
    const near = Math.exp(-(((index - at) / 2.2) ** 2));

    return {
      rise: Math.max(rise, 0.3 * near),
      alpha: Math.max(alpha, bars.dim + (1 - bars.dim) * near),
    };
  }

  if (mode === "waiting") {
    // Nothing heard yet: the right end, where a voice comes in, breathes.
    const breath = 0.45 * Math.exp(-((age / 2.5) ** 2)) * (0.5 + 0.5 * Math.sin(seconds * 2.2));

    return { rise, alpha: clamp(alpha + breath) };
  }

  return { rise, alpha };
}
