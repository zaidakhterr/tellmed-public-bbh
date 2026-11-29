import assert from "node:assert/strict";
import { test } from "node:test";
import { nextPolled, type Polled, refusalOf } from "./poll.ts";

type Week = { patients: string[] };

const shown: Polled<Week> = { key: "w1", data: { patients: ["Anna Weber"] } };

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
  [shown, "signed-out", { key: "w1", data: "signed-out" }],
  [shown, "missing", { key: "w1", data: "missing" }],
  // Nothing shown yet: the failure itself.
  [undefined, "failed", { key: "w1", data: "failed" }],
  // Once refused, a later failure doesn't bring anything back.
  [{ key: "w1", data: "missing" }, "failed", { key: "w1", data: "failed" }],
  // New data replaces the old.
  [shown, { patients: [] }, { key: "w1", data: { patients: [] } }],
];

test("a poll answer that refuses the account drops what the page held", () => {
  for (const [previous, next, after] of table) {
    assert.deepEqual(nextPolled(previous, "w1", next), after);
  }
});

test("another key starts over, a failure included", () => {
  assert.deepEqual(nextPolled(shown, "w2", "failed"), { key: "w2", data: "failed" });
});
