// Greedy label placement in screen space: highest priority first, each label tries
// its own part (when it fits there), then positions around its anchor with a
// leader line, and is dropped when every position collides.

export type Rect = { x: number; y: number; w: number; h: number };

export type Candidate = {
  id: string;
  text: string;
  /** Anchor on screen. */
  ax: number;
  ay: number;
  w: number;
  h: number;
  priority: number;
  /** Area of the part on the frame, to break ties: bigger first. */
  size: number;
  /** The label fits on the part itself, at its anchor. */
  fits: boolean;
  box: Rect;
  fade: number;
};

export type Placed = Rect & {
  id: string;
  text: string;
  ax: number;
  ay: number;
  leader: [number, number] | null;
  fade: number;
};

const pad = 2;

function overlaps(a: Rect, b: Rect) {
  return (
    a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y
  );
}

function inside(a: Rect, area: Rect) {
  return (
    a.x >= area.x && a.y >= area.y && a.x + a.w <= area.x + area.w && a.y + a.h <= area.y + area.h
  );
}

/** Does the segment p-q cross the rectangle (Liang-Barsky)? */
function segmentHits(px: number, py: number, qx: number, qy: number, r: Rect) {
  let t0 = 0;
  let t1 = 1;
  const dx = qx - px;
  const dy = qy - py;

  const checks: [number, number][] = [
    [-dx, px - r.x],
    [dx, r.x + r.w - px],
    [-dy, py - r.y],
    [dy, r.y + r.h - py],
  ];

  for (const [p, q] of checks) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const t = q / p;

      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);

      if (t0 > t1) return false;
    }
  }

  return true;
}

/** The point on the rectangle's edge nearest to (x, y): where a leader line ends. */
function nearestEdge(r: Rect, x: number, y: number): [number, number] {
  return [Math.min(Math.max(x, r.x), r.x + r.w), Math.min(Math.max(y, r.y), r.y + r.h)];
}

const directions: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0.75, -0.66],
  [-0.75, -0.66],
  [0.75, 0.66],
  [-0.75, 0.66],
  [0, -1],
  [0, 1],
];

const distances = [16, 34, 58, 90];

export function placeLabels(candidates: Candidate[], area: Rect, obstacles: Rect[]): Placed[] {
  const sorted = [...candidates].sort((a, b) => b.priority - a.priority || b.size - a.size);
  const placed: Placed[] = [];
  const blocked: Rect[] = [...obstacles];
  const leaders: [number, number, number, number][] = [];
  // Every anchor dot of a placed label is an obstacle too.
  const dots: Rect[] = [];

  const free = (r: Rect, leader: [number, number] | null, c: Candidate) => {
    if (!inside(r, area)) return false;

    for (const b of blocked) if (overlaps(r, b)) return false;

    for (const d of dots) if (overlaps(r, d)) return false;

    for (const [x1, y1, x2, y2] of leaders) if (segmentHits(x1, y1, x2, y2, r)) return false;

    if (leader) {
      for (const b of blocked) if (segmentHits(c.ax, c.ay, leader[0], leader[1], b)) return false;
    }

    return true;
  };

  for (const c of sorted) {
    let done: Placed | null = null;

    if (c.fits) {
      const r = { x: c.ax - c.w / 2, y: c.ay - c.h / 2, w: c.w, h: c.h };

      if (free(r, null, c))
        done = { ...r, id: c.id, text: c.text, ax: c.ax, ay: c.ay, leader: null, fade: c.fade };
    }

    if (!done) {
      search: for (const dist of distances) {
        for (const [dx, dy] of directions) {
          const px = c.ax + dx * dist;
          const py = c.ay + dy * dist;

          const r = {
            x: dx > 0.1 ? px : dx < -0.1 ? px - c.w : px - c.w / 2,
            y: dy > 0.1 ? py : dy < -0.1 ? py - c.h : py - c.h / 2,
            w: c.w,
            h: c.h,
          };

          const leader = nearestEdge(r, c.ax, c.ay);

          if (free(r, leader, c)) {
            done = { ...r, id: c.id, text: c.text, ax: c.ax, ay: c.ay, leader, fade: c.fade };
            break search;
          }
        }
      }
    }

    if (!done) continue;
    placed.push(done);
    blocked.push(done);

    if (done.leader) {
      leaders.push([c.ax, c.ay, done.leader[0], done.leader[1]]);
      dots.push({ x: c.ax - 3, y: c.ay - 3, w: 6, h: 6 });
    }
  }

  return placed;
}
