/** What the face is doing. */
export type FaceMode = "still" | "waiting" | "listening" | "thinking" | "speaking" | "held";

/**
 * How the ball is turned, in radians: `yaw` to the viewer's right, `pitch`
 * down, `roll` clockwise; and how open the eyes are.
 */
export type Turn = { yaw: number; pitch: number; roll: number; open: number };

/** A point on the drawn disc, in disc radii from its centre (right and down are positive). */
export type Point = readonly [number, number];

export const face = {
  /** Half the angle between the eyes. */
  apart: 0.36,
  /** The eyes sit a little above the ball's equator. */
  lift: -0.08,
  /** An open eye's half width and half height, as angles on the ball. */
  eye: { wide: 0.16, tall: 0.28 },
  /** How much taller the eyes get at the loudest speech. */
  talk: 0.35,
  /** Seconds between blinks, and how long one takes. */
  blink: { every: 3.9, takes: 0.16 },
  /** Seconds a glance is held while waiting. */
  glance: 2.6,
  /** Seconds the ball takes to come most of the way round to a new turn. */
  settle: 0.16,
  /** Points on one eye's outline. */
  steps: 32,
};

/** Where the ball rests between glances while nothing is heard: yaw, pitch, roll. */
const glances: readonly (readonly [number, number, number])[] = [
  [0, 0, 0],
  [0.7, -0.18, 0.2],
  [-0.62, 0.1, -0.16],
  [0.25, 0.3, 0.06],
  [0, 0, 0],
  [-0.75, -0.28, -0.24],
  [0.62, 0.2, 0.16],
];

/**
 * How the ball is turned in a mode at a time. Waiting, it turns from glance
 * to glance; listening, it turns toward the bars beside it, head tilted, eyes
 * wide; thinking, it looks up and rocks from side to side; speaking, it faces
 * the patient and nods a little; held, it looks down with the eyes shut.
 */
export function turnFor(mode: FaceMode, seconds: number): Turn {
  if (mode === "waiting") {
    const [yaw = 0, pitch = 0, roll = 0] =
      glances[Math.floor(seconds / face.glance) % glances.length] ?? [];

    return { yaw, pitch, roll, open: 1 };
  }

  if (mode === "listening") {
    return { yaw: 0.55 + 0.05 * Math.sin(seconds * 1.1), pitch: -0.06, roll: 0.14, open: 1.08 };
  }

  if (mode === "thinking") {
    const rock = Math.sin(seconds * 2);

    return {
      yaw: 0.72 * rock,
      pitch: -0.42 + 0.08 * Math.cos(seconds * 4),
      roll: 0.24 * rock,
      open: 1,
    };
  }

  if (mode === "speaking") {
    return {
      yaw: 0.14 * Math.sin(seconds * 1.3),
      pitch: 0.06 * Math.sin(seconds * 2.1),
      roll: 0.07 * Math.sin(seconds * 0.9),
      open: 1,
    };
  }

  if (mode === "held") return { yaw: 0, pitch: 0.22, roll: 0, open: 0.14 };

  return { yaw: 0, pitch: 0, roll: 0, open: 1 };
}

/** How open the lids are at a time, 1 except for the short dip of a blink. Shut eyes don't blink. */
export function lids(mode: FaceMode, seconds: number): number {
  if (mode === "held") return 1;

  // The blink closes each round, so a face that has just appeared doesn't open with one.
  const into =
    ((seconds % face.blink.every) - (face.blink.every - face.blink.takes)) / face.blink.takes;

  if (into < 0) return 1;

  // Down and up again, never fully shut.
  return 0.1 + 0.9 * Math.abs(into * 2 - 1);
}

/** The shown turn one frame later: most of the way to `target` after `face.settle` seconds. */
export function follow(shown: Turn, target: Turn, elapsed: number): Turn {
  const toward = 1 - Math.exp(-elapsed / face.settle);

  return {
    yaw: shown.yaw + (target.yaw - shown.yaw) * toward,
    pitch: shown.pitch + (target.pitch - shown.pitch) * toward,
    roll: shown.roll + (target.roll - shown.roll) * toward,
    open: shown.open + (target.open - shown.open) * toward,
  };
}

/**
 * One eye's outline as it is seen: the eye is a pill painted on a ball, the
 * ball is turned by `turn`, and every point of the pill's edge is dropped
 * straight onto the screen. So nothing here slides in two dimensions: an eye
 * that turns toward the edge gets narrower, bends along the edge and tilts,
 * as a mark on a real ball does, and a point that has gone round the back is
 * held at the edge. That alone makes the flat disc read as a ball. `side` is
 * -1 for the eye on the viewer's left; `speech` (0 to 1) makes the eye
 * taller. Empty when the eye's middle is on the far side.
 */
export function eyeOutline(turn: Turn, side: -1 | 1, speech: number): Point[] {
  const middle = onScreen(turn, side * face.apart, face.lift);

  if (middle.depth <= 0) return [];

  const tall = face.eye.tall * turn.open * (1 + face.talk * speech);
  // A pill: two half circles joined by straight sides. A nearly shut eye is a flat oval.
  const cap = Math.min(face.eye.wide, tall);
  const straight = tall - cap;

  return Array.from({ length: face.steps }, (_, index): Point => {
    // Half a step off, so no point falls where the straight sides meet the caps.
    const angle = ((index + 0.5) / face.steps) * Math.PI * 2;
    const across = face.eye.wide * Math.cos(angle);
    const along = Math.sign(Math.sin(angle)) * straight + cap * Math.sin(angle);
    const seen = onScreen(turn, side * face.apart + across, face.lift + along);

    if (seen.depth >= 0) return [seen.x, seen.y];

    // Round the back: keep it on the ball's edge.
    const far = Math.hypot(seen.x, seen.y) || 1;

    return [seen.x / far, seen.y / far];
  });
}

/** A point of the ball, given by its longitude and latitude on the unturned ball, as the viewer sees it. */
function onScreen(turn: Turn, longitude: number, latitude: number) {
  // Yaw turns the ball about its upright axis, so it only adds to the longitude.
  const round = longitude + turn.yaw;
  const x = Math.sin(round) * Math.cos(latitude);
  const y = Math.sin(latitude);
  const z = Math.cos(round) * Math.cos(latitude);
  // Pitch tips the front of the ball down.
  const down = y * Math.cos(turn.pitch) + z * Math.sin(turn.pitch);
  const depth = z * Math.cos(turn.pitch) - y * Math.sin(turn.pitch);

  // Roll turns the picture; dropping `depth` is the view from straight ahead.
  return {
    x: x * Math.cos(turn.roll) - down * Math.sin(turn.roll),
    y: x * Math.sin(turn.roll) + down * Math.cos(turn.roll),
    depth,
  };
}

/** An outline as SVG path data, in a box that is `scale` units from the centre to the edge. */
export function outlinePath(points: readonly Point[], scale: number): string {
  if (points.length === 0) return "";

  const marks = points.map(([x, y]) => `${(x * scale).toFixed(2)} ${(y * scale).toFixed(2)}`);

  return `M${marks.join("L")}Z`;
}
