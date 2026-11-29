/** Freehand strokes on the body frame: pure helpers, so Node's test runner can load them. */

export type Point = [number, number];

function between(value: number, low: number, high: number) {
  return Math.min(high, Math.max(low, value));
}

/** Distance from p to the segment a–b. */
function offLine(p: Point, a: Point, b: Point) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : between(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length, 0, 1);

  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Ramer–Douglas–Peucker: drop the points that lie within `tolerance` of the line. */
function reduce(points: readonly Point[], tolerance: number): Point[] {
  const first = points[0];
  const last = points[points.length - 1];

  if (!first || !last || points.length < 3) return [...points];

  let far = 0;
  let at = 0;

  for (let index = 1; index < points.length - 1; index += 1) {
    const point = points[index];

    if (!point) continue;

    const distance = offLine(point, first, last);

    if (distance > far) {
      far = distance;
      at = index;
    }
  }

  // A closed loop has its ends together, so split at the far point anyway.
  if (far <= tolerance) return [first, last];

  const head = reduce(points.slice(0, at + 1), tolerance);
  const tail = reduce(points.slice(at), tolerance);

  return [...head.slice(0, -1), ...tail];
}

/**
 * A drawn stroke as a few dozen points at most: inside the frame (0 to 1),
 * rounded to 4 places, simplified until it has no more than `most` points.
 */
export function simplify(points: readonly Point[], most = 60): Point[] {
  const inside = points.map(
    ([x, y]): Point => [
      Math.round(between(x, 0, 1) * 10000) / 10000,
      Math.round(between(y, 0, 1) * 10000) / 10000,
    ],
  );

  let tolerance = 0.002;
  let result = reduce(inside, tolerance);

  while (result.length > most) {
    tolerance *= 1.5;
    result = reduce(inside, tolerance);
  }

  return result;
}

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
