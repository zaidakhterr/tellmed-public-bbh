import assert from "node:assert/strict";
import { test } from "node:test";
import { isCurrentSession, sessionChanged, sessionGeneration } from "./sessionGeneration.ts";

test("an answer requested before the session changed is no longer current", () => {
  const before = sessionGeneration();

  assert.equal(isCurrentSession(before), true);

  // Sign-out (here or in another tab) while the load was on its way.
  sessionChanged();
  assert.equal(isCurrentSession(before), false);

  const after = sessionGeneration();

  assert.equal(isCurrentSession(after), true);
  sessionChanged();
  assert.equal(isCurrentSession(after), false);
});
