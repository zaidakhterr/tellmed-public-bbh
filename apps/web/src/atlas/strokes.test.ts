import assert from "node:assert/strict";
import { test } from "node:test";
import { bounds } from "./strokes.ts";

test("bounds hold every point", () => {
  assert.deepEqual(
    bounds([
      [0.5, 0.75],
      [0.25, 1],
      [0.75, 0.5],
    ]),
    { x: 0.25, y: 0.5, width: 0.5, height: 0.5 },
  );
});

test("bounds of nothing is undefined", () => {
  assert.equal(bounds([]), undefined);
});
