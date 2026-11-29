import assert from "node:assert/strict";
import { test } from "node:test";
import { confirmMarked, markChecks } from "./marks.ts";

function counter(counts: number[]) {
  const asked: number[] = [];
  const waited: number[] = [];

  return {
    asked,
    waited,
    check: {
      count: async () => {
        asked.push(asked.length);

        return counts[asked.length - 1] ?? 0;
      },
      wait: async (ms: number) => {
        waited.push(ms);
      },
    },
  };
}

test("a turn without the flag counts nothing", async () => {
  for (const claimed of [undefined, false]) {
    const { asked, check } = counter([1]);

    assert.equal(await confirmMarked(claimed, check), false);
    assert.equal(asked.length, 0);
  }
});

test("the flag counts when the intake has a mark", async () => {
  const { asked, waited, check } = counter([2]);

  assert.equal(await confirmMarked(true, check), true);
  assert.equal(asked.length, 1);
  assert.deepEqual(waited, []);
});

test("a mark whose save lands a moment after Done still counts", async () => {
  const { asked, check } = counter([0, 1]);

  assert.equal(await confirmMarked(true, check), true);
  assert.equal(asked.length, 2);
});

test("the flag is ignored when the intake has no pin and no line", async () => {
  const { asked, waited, check } = counter([0, 0, 0]);

  assert.equal(await confirmMarked(true, check), false);
  assert.equal(asked.length, markChecks.length);
  assert.ok(waited.reduce((a, b) => a + b, 0) <= 1000);
});
