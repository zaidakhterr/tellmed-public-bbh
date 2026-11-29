import assert from "node:assert/strict";
import { test } from "node:test";
import {
  eyeOutline,
  type FaceMode,
  face,
  follow,
  lids,
  outlinePath,
  type Point,
  type Turn,
  turnFor,
} from "./face.ts";

const modes: FaceMode[] = ["still", "waiting", "listening", "thinking", "speaking", "held"];
const ahead: Turn = { yaw: 0, pitch: 0, roll: 0, open: 1 };

function span(points: readonly Point[], axis: 0 | 1): number {
  const values = points.map((point) => point[axis]);

  return Math.max(...values) - Math.min(...values);
}

function middle(points: readonly Point[], axis: 0 | 1): number {
  return points.reduce((sum, point) => sum + point[axis], 0) / points.length;
}

/** Equal to within a thousandth of the disc: the outline is a row of sampled points. */
function near(a: number, b: number) {
  assert.ok(Math.abs(a - b) < 1e-3, `${a} is not ${b}`);
}

test("facing ahead the eyes mirror each other and sit above the middle", () => {
  const left = eyeOutline(ahead, -1, 0);
  const right = eyeOutline(ahead, 1, 0);

  near(middle(left, 0), -middle(right, 0));
  near(middle(left, 1), middle(right, 1));
  near(span(left, 0), span(right, 0));
  assert.ok(middle(left, 1) < 0);
  assert.ok(span(left, 1) > span(left, 0), "an eye is taller than wide");
});

test("turned right, both eyes move right and the leading one is squeezed against the edge", () => {
  const turned: Turn = { ...ahead, yaw: 0.7 };
  const left = eyeOutline(turned, -1, 0);
  const right = eyeOutline(turned, 1, 0);

  assert.ok(middle(left, 0) > middle(eyeOutline(ahead, -1, 0), 0));
  assert.ok(middle(right, 0) > middle(eyeOutline(ahead, 1, 0), 0));
  assert.ok(span(right, 0) < span(left, 0) * 0.6, "the eye near the edge is much narrower");
  // On a ball the pair also closes up as it nears the edge.
  assert.ok(middle(right, 0) - middle(left, 0) < 2 * middle(eyeOutline(ahead, 1, 0), 0));
});

test("an eye near the edge bends with it: its top and bottom lean in toward the middle", () => {
  const outline = eyeOutline({ ...ahead, yaw: 0.8 }, 1, 0);
  const top = outline.reduce((best, point) => (point[1] < best[1] ? point : best));
  const outer = Math.max(...outline.map((point) => point[0]));

  // A pill sliding on a plate would keep its top straight above its middle.
  assert.ok(top[0] < outer - 0.01);
});

test("looking down moves the eyes down and squeezes them; rolling tilts the pair", () => {
  const down = eyeOutline({ ...ahead, pitch: 0.6 }, 1, 0);
  const level = eyeOutline(ahead, 1, 0);

  assert.ok(middle(down, 1) > middle(level, 1));
  assert.ok(span(down, 1) < span(level, 1));

  const rolled: Turn = { ...ahead, roll: 0.3 };

  assert.ok(middle(eyeOutline(rolled, 1, 0), 1) > middle(eyeOutline(rolled, -1, 0), 1));
});

test("an eye turned round the back is not drawn, and none ever leaves the disc", () => {
  assert.deepEqual(eyeOutline({ ...ahead, yaw: 1.4 }, 1, 0), []);
  assert.equal(outlinePath([], 50), "");

  for (const mode of modes) {
    for (let seconds = 0; seconds < 40; seconds += 0.05) {
      const turn = turnFor(mode, seconds);
      const points = [...eyeOutline(turn, -1, 1), ...eyeOutline(turn, 1, 1)];

      assert.equal(
        points.length,
        face.steps * 2,
        `${mode} at ${seconds}: both eyes face the viewer`,
      );

      for (const [x, y] of points) {
        assert.ok(Math.hypot(x, y) <= 1 + 1e-9, `${mode} at ${seconds}: a point at ${x}, ${y}`);
      }
    }
  }
});

test("speech makes the eyes taller and hardly wider", () => {
  const quiet = eyeOutline(ahead, 1, 0);
  const loud = eyeOutline(ahead, 1, 1);

  assert.ok(span(loud, 1) > span(quiet, 1) * 1.2);
  assert.ok(span(loud, 0) < span(quiet, 0) * 1.05);
});

test("held, the eyes are flat lines and don't blink", () => {
  const shut = eyeOutline(turnFor("held", 3), 1, 0);

  assert.ok(span(shut, 1) < span(shut, 0) / 2);
  assert.equal(lids("held", 0.05), 1);
});

test("a blink is a short dip that never shuts the eyes fully", () => {
  const half = face.blink.every - face.blink.takes / 2;

  assert.ok(lids("waiting", half) < 0.2);
  assert.ok(lids("waiting", half) > 0);
  assert.equal(lids("waiting", 0), 1, "a face that has just appeared has its eyes open");
  assert.equal(lids("waiting", face.blink.every / 2), 1);
  assert.equal(lids("waiting", face.blink.every + 0.01), 1);
});

test("waiting, the ball turns from glance to glance; thinking, it looks up", () => {
  const first = turnFor("waiting", 0.1);

  assert.deepEqual(first, turnFor("waiting", face.glance - 0.1));
  assert.notDeepEqual(first, turnFor("waiting", face.glance + 0.1));

  for (let seconds = 0; seconds < 10; seconds += 0.1) {
    assert.ok(turnFor("thinking", seconds).pitch < 0);
  }
});

test("the shown turn follows its target without overshooting", () => {
  const target: Turn = { yaw: 0.7, pitch: -0.2, roll: 0.2, open: 1 };
  const soon = follow(ahead, target, 0.016);
  const later = follow(ahead, target, 1);

  assert.ok(soon.yaw > 0 && soon.yaw < 0.2);
  assert.ok(later.yaw > 0.69 && later.yaw <= 0.7);
  assert.deepEqual(follow(target, target, 0.016), target);
});

test("the outline is written as a closed path in the box's units", () => {
  assert.equal(
    outlinePath(
      [
        [0, 0],
        [0.5, -0.25],
      ],
      50,
    ),
    "M0.00 0.00L25.00 -12.50Z",
  );
});
