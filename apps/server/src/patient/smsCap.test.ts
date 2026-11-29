import assert from "node:assert/strict";
import { test } from "node:test";
import { smsAllowed, smsLimits } from "./smsCap.ts";

test("a number gets three texts in its window, a clinic sixty in its hour", () => {
  const table: [string, number, number, boolean][] = [
    ["the first text", 0, 0, true],
    ["the third to one number", 2, 2, true],
    ["a fourth to the same number", 3, 3, false],
    ["another number while one is held", 0, 3, true],
    ["the clinic's sixtieth", 0, 59, true],
    ["the clinic's sixty-first", 0, 60, false],
  ];

  for (const [name, toNumber, total, expected] of table) {
    assert.equal(smsAllowed({ toNumber, total }), expected, name);
  }
});

test("the limits stay as they were", () => {
  assert.deepEqual(smsLimits, {
    perNumber: 3,
    perNumberMs: 10 * 60_000,
    total: 60,
    totalMs: 60 * 60_000,
  });
});

test("smaller limits apply as given", () => {
  const limits = { perNumber: 1, perNumberMs: 1000, total: 2, totalMs: 5000 };

  assert.equal(smsAllowed({ toNumber: 0, total: 1 }, limits), true);
  assert.equal(smsAllowed({ toNumber: 1, total: 1 }, limits), false);
  assert.equal(smsAllowed({ toNumber: 0, total: 2 }, limits), false);
});
