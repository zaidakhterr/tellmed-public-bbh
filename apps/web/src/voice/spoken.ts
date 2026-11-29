/**
 * The agent's own speech as it plays, as a level over time, for the screen to
 * draw. Speech arrives as PCM chunks that are queued on the audio clock; each
 * chunk is cut into short windows with a level each, and the level "now" is
 * the window the clock is in. Nothing is added to the audio path.
 */

/** A stretch of queued speech on the audio clock (seconds) and how loud it is, 0 to 1. */
export type SpokenWindow = { from: number; until: number; level: number };

/** One level per this much speech: the rate the microphone's level changes at too. */
export const windowSeconds = 0.08;

/**
 * The windows of one chunk that starts playing at `at`. Speech is far louder
 * than a microphone's signal, so the scale is its own: silence is 0, a quiet
 * syllable about a third, speech at its usual level about three quarters.
 */
export function chunkWindows(samples: Float32Array, rate: number, at: number): SpokenWindow[] {
  const size = Math.max(1, Math.round(rate * windowSeconds));
  const windows: SpokenWindow[] = [];

  for (let start = 0; start < samples.length; start += size) {
    const end = Math.min(samples.length, start + size);
    let sum = 0;

    for (let index = start; index < end; index += 1) sum += (samples[index] ?? 0) ** 2;

    const db = 20 * Math.log10(Math.sqrt(sum / (end - start)) + 1e-10);

    windows.push({
      from: at + start / rate,
      until: at + end / rate,
      level: Math.min(1, Math.max(0, (db + 45) / 35)),
    });
  }

  return windows;
}

/** The level playing at `now`; windows that are over are dropped from `windows`. */
export function levelAt(windows: SpokenWindow[], now: number): number {
  let over = 0;

  while (over < windows.length && (windows[over]?.until ?? 0) <= now) over += 1;

  if (over > 0) windows.splice(0, over);

  const playing = windows[0];

  return playing && playing.from <= now ? playing.level : 0;
}
