import assert from "node:assert/strict";
import { test } from "node:test";
import { bounds, type Point, simplify } from "./strokes.ts";

test("a drawn circle keeps its form in a few dozen points", () => {
  const circle: Point[] = [];

  for (let step = 0; step <= 400; step += 1) {
    const angle = (step / 400) * Math.PI * 2;

    circle.push([0.4 + Math.cos(angle) * 0.08, 0.7 + Math.sin(angle) * 0.05]);
  }

  const simple = simplify(circle);

  assert.ok(simple.length >= 8 && simple.length <= 60, `${simple.length} points`);
  assert.deepEqual(bounds(simple), bounds(simplify(circle, 1000)));
});

test("points outside the frame are pulled back onto it", () => {
  const simple = simplify([
    [-0.2, 0.5],
    [0.5, 0.5],
    [1.3, 1.2],
  ]);

  for (const [x, y] of simple) {
    assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1);
  }
});

test("bounds of nothing is undefined", () => {
  assert.equal(bounds([]), undefined);
});
