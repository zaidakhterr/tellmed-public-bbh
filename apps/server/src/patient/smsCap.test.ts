import assert from "node:assert/strict";
import { test } from "node:test";
import { createSmsCap } from "./smsCap.ts";

const limits = { perNumber: 2, perNumberMs: 1000, total: 3, totalMs: 5000 };

test("a number gets its texts, then no more until its window has passed", () => {
  const cap = createSmsCap(limits);

  assert.equal(cap.allow("+491", 0), true);
  assert.equal(cap.allow("+491", 100), true);
  assert.equal(cap.allow("+491", 200), false);
  assert.equal(cap.allow("+492", 200), true, "another number is not held back");
  assert.equal(cap.allow("+491", 1001), false, "the total for the hour is used up");
});

test("a refused text is not counted", () => {
  const cap = createSmsCap({ ...limits, total: 10 });

  assert.equal(cap.allow("+491", 0), true);
  assert.equal(cap.allow("+491", 10), true);

  for (let at = 20; at < 900; at += 20) assert.equal(cap.allow("+491", at), false);

  assert.equal(cap.allow("+491", 1011), true, "the window is counted from the texts that went out");
});

test("the total cap frees up as texts age out", () => {
  const cap = createSmsCap(limits);

  assert.equal(cap.allow("+491", 0), true);
  assert.equal(cap.allow("+492", 0), true);
  assert.equal(cap.allow("+493", 0), true);
  assert.equal(cap.allow("+494", 100), false);
  assert.equal(cap.allow("+494", 5001), true);
});
