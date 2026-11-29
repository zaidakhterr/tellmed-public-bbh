import assert from "node:assert/strict";
import { test } from "node:test";
import { chunkWindows, levelAt, windowSeconds } from "./spoken.ts";

const rate = 24_000;

/** A sine at `amplitude` for `seconds`. */
function tone(amplitude: number, seconds: number): Float32Array {
  return Float32Array.from(
    { length: Math.round(rate * seconds) },
    (_, index) => amplitude * Math.sin((2 * Math.PI * 220 * index) / rate),
  );
}

test("a chunk is cut into windows that follow each other on the clock", () => {
  const windows = chunkWindows(tone(0.2, 0.2), rate, 10);

  assert.equal(windows.length, 3);
  assert.equal(windows[0]?.from, 10);
  assert.ok(Math.abs((windows[0]?.until ?? 0) - (10 + windowSeconds)) < 1e-9);
  assert.equal(windows[1]?.from, windows[0]?.until);
  assert.ok(Math.abs((windows[2]?.until ?? 0) - 10.2) < 1e-9);
});

test("silence is 0, louder speech is higher, and nothing passes 1", () => {
  const silent = chunkWindows(new Float32Array(1920), rate, 0)[0]?.level ?? -1;
  const quiet = chunkWindows(tone(0.03, 0.08), rate, 0)[0]?.level ?? -1;
  const usual = chunkWindows(tone(0.2, 0.08), rate, 0)[0]?.level ?? -1;
  const full = chunkWindows(tone(1, 0.08), rate, 0)[0]?.level ?? -1;

  assert.equal(silent, 0);
  assert.ok(quiet > 0.2 && quiet < 0.5, `quiet ${quiet}`);
  assert.ok(usual > 0.65 && usual < 0.9, `usual ${usual}`);
  assert.ok(full > usual && full <= 1);
});

test("the level is the window the clock is in, and 0 before, between and after", () => {
  const windows = [
    ...chunkWindows(tone(0.2, 0.16), rate, 5),
    ...chunkWindows(tone(0.03, 0.08), rate, 6),
  ];

  const first = windows[0]?.level ?? 0;
  const second = windows[1]?.level ?? 0;
  const quiet = windows[2]?.level ?? 0;

  assert.equal(levelAt(windows, 4.9), 0);
  assert.equal(levelAt(windows, 5.01), first);
  assert.equal(levelAt(windows, 5.1), second);
  assert.equal(levelAt(windows, 5.5), 0);
  assert.equal(windows.length, 1);
  assert.equal(levelAt(windows, 6.04), quiet);
  assert.equal(levelAt(windows, 7), 0);
  assert.equal(windows.length, 0);
});
