import assert from "node:assert/strict";
import { test } from "node:test";
import { closesOnRelease, dragOffset, releaseSpeed } from "./sheetDrag.ts";

test("downwards the sheet follows the finger 1:1", () => {
  assert.equal(dragOffset(0), 0);
  assert.equal(dragOffset(1), 1);
  assert.equal(dragOffset(240), 240);
});

test("upwards it gives way less and less and never passes the limit", () => {
  const small = dragOffset(-20);
  const large = dragOffset(-400);
  const huge = dragOffset(-4000);

  assert.ok(small < 0 && small > -20, "moves less than the finger");
  assert.ok(large < small, "moves further for a longer pull");
  assert.ok(large - huge < small - large, "each further pixel moves it less");
  assert.ok(huge > -32, "stays inside the limit");
});

test("the speed at release comes from the last 100 ms only", () => {
  // A slow drag for a second, then a quick 60 px in the last 60 ms.
  const samples = [
    { at: 0, y: 100 },
    { at: 800, y: 140 },
    { at: 940, y: 150 },
    { at: 970, y: 180 },
    { at: 1000, y: 210 },
  ];

  assert.equal(releaseSpeed(samples), 1);
  assert.equal(releaseSpeed([]), 0);
  assert.equal(releaseSpeed([{ at: 5, y: 10 }]), 0);
});

test("a long drag closes, a short one snaps back", () => {
  assert.equal(closesOnRelease({ moved: 260, speed: 0, height: 800 }), true);
  assert.equal(closesOnRelease({ moved: 120, speed: 0.1, height: 800 }), false);
});

test("a flick closes from a short distance, a tap on the handle never does", () => {
  assert.equal(closesOnRelease({ moved: 40, speed: 0.9, height: 800 }), true);
  assert.equal(closesOnRelease({ moved: 4, speed: 0.9, height: 800 }), false);
});

test("a finger moving back up at release keeps the sheet open", () => {
  assert.equal(closesOnRelease({ moved: 500, speed: -0.2, height: 800 }), false);
});
