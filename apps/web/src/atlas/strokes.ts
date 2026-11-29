/** Marks on the body frame: pure helpers, so Node's test runner can load them. */

export type Point = [number, number];

/** The smallest box holding every point, or undefined for none. */
export function bounds(points: readonly Point[]) {
  const [first] = points;

  if (!first) return undefined;

  let [left, top] = first;
  let [right, bottom] = first;

  for (const [x, y] of points) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }

  return { x: left, y: top, width: right - left, height: bottom - top };
}
