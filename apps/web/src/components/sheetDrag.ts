/**
 * The maths of dragging a bottom sheet by its handle: where the sheet sits under the finger,
 * and whether letting go closes it. Pure, so it is tested without a browser.
 */

/** A drag sample: the finger's height on screen (px) at a time (ms). */
export type DragSample = { at: number; y: number };

/** Dragged further than this part of the sheet's height, letting go closes it. */
const closeAtPart = 0.3;

/** A flick: faster than this (px per ms) downwards closes the sheet from any distance. */
const flick = 0.5;

/** A flick still has to travel this far (px), so a tap on the handle closes nothing. */
const flickDistance = 12;

/** Only the last samples within this time (ms) count for the speed at release. */
const speedWindow = 100;

/**
 * How far the sheet moves for a finger `moved` px from where it took hold. Downwards the sheet
 * is the finger, 1:1. Upwards it has nowhere to go, so it gives way less and less (a rubber
 * band, never further than `limit` px) instead of stopping like a wall.
 */
export function dragOffset(moved: number, limit = 32): number {
  if (moved >= 0) return moved;

  const pull = -moved;

  return -(pull * limit) / (pull + limit * 2);
}

/** The finger's speed at release in px per ms, downwards positive, from its last samples. */
export function releaseSpeed(samples: readonly DragSample[]): number {
  const last = samples.at(-1);

  if (!last) return 0;

  const first = samples.find((sample) => last.at - sample.at <= speedWindow) ?? last;
  const elapsed = last.at - first.at;

  return elapsed > 0 ? (last.y - first.y) / elapsed : 0;
}

/**
 * Whether letting go closes the sheet: it was dragged down past part of its height, or flicked
 * downwards. A finger moving back up at release keeps it open, however far it had come.
 */
export function closesOnRelease(drag: { moved: number; speed: number; height: number }): boolean {
  if (drag.speed < 0) return false;

  if (drag.speed > flick && drag.moved > flickDistance) return true;

  return drag.height > 0 && drag.moved > drag.height * closeAtPart;
}
