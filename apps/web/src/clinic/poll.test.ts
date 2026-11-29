import assert from "node:assert/strict";
import { test } from "node:test";
import { nextPolled, type Polled, refusalOf } from "./poll.ts";

type Week = { patients: string[] };

const shown: Polled<Week> = { key: "w1", data: { patients: ["Anna Weber"] }, sent: 1 };

test("statuses: 401 is signed out, 403 and 404 not this account's, the rest a failure", () => {
  assert.equal(refusalOf(401), "signed-out");
  assert.equal(refusalOf(403), "missing");
  assert.equal(refusalOf(404), "missing");
  assert.equal(refusalOf(500), "failed");
  assert.equal(refusalOf(503), "failed");
});

/** What was on screen, the answer, and what the page holds after it. */
const table: [Polled<Week> | undefined, Week | ReturnType<typeof refusalOf>, Polled<Week>][] = [
  // A failed refresh (network, 5xx) keeps the names on screen.
  [shown, "failed", shown],
  // A refusal drops them at once.
  [shown, "signed-out", { key: "w1", data: "signed-out", sent: 2 }],
  [shown, "missing", { key: "w1", data: "missing", sent: 2 }],
  // Nothing shown yet: the failure itself.
  [undefined, "failed", { key: "w1", data: "failed", sent: 2 }],
  // Once refused, a later failure doesn't bring anything back.
  [{ key: "w1", data: "missing", sent: 1 }, "failed", { key: "w1", data: "failed", sent: 2 }],
  // New data replaces the old.
  [shown, { patients: [] }, { key: "w1", data: { patients: [] }, sent: 2 }],
];

test("a poll answer that refuses the account drops what the page held", () => {
  for (const [previous, next, after] of table) {
    assert.deepEqual(nextPolled(previous, "w1", next, 2), after);
  }
});

test("another key starts over, a failure included", () => {
  assert.deepEqual(nextPolled({ ...shown, sent: 5 }, "w2", "failed", 1), {
    key: "w2",
    data: "failed",
    sent: 1,
  });
});

test("an answer to an older request than the one shown is dropped", () => {
  // Request 3 answered first, with the account's narrower scope (403 after a role change).
  const narrowed: Polled<Week> = { key: "w1", data: "missing", sent: 3 };

  // Request 2, sent before the change, arrives late with the old scope's names: not shown.
  assert.deepEqual(nextPolled(narrowed, "w1", { patients: ["Anna Weber"] }, 2), narrowed);
  assert.deepEqual(nextPolled(shown, "w1", { patients: [] }, 0), shown);
  // The same or a newer request is applied.
  assert.deepEqual(nextPolled(narrowed, "w1", { patients: [] }, 4), {
    key: "w1",
    data: { patients: [] },
    sent: 4,
  });
});
