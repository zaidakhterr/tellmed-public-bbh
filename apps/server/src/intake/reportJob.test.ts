import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type Attempt,
  type AttemptOutcome,
  firstAttempt,
  nextAttempt,
  reportPhase,
  saveOutcome,
} from "./reportJob.ts";

test("a report is owed only by a completed intake without one", () => {
  assert.equal(reportPhase("open", false), "none");
  assert.equal(reportPhase("emergency", false), "none");
  assert.equal(reportPhase("completed", false), "owed");
  assert.equal(reportPhase("completed", true), "written");
  assert.equal(reportPhase("emergency", true), "written");
});

test("every transition of a claimed report job", () => {
  const second: Attempt = { number: 2, waitMs: 2000 };
  const third: Attempt = { number: 3, waitMs: 5000 };

  const table: [Attempt, AttemptOutcome, Attempt | undefined][] = [
    [firstAttempt, "written", undefined],
    [firstAttempt, "lost", undefined],
    [second, "lost", undefined],
    [third, "lost", undefined],
    [firstAttempt, "failed", second],
    [second, "written", undefined],
    [second, "failed", third],
    [third, "written", undefined],
    [third, "failed", undefined],
  ];

  for (const [attempt, outcome, next] of table) {
    assert.deepEqual(nextAttempt(attempt, outcome), next, `${attempt.number} ${outcome}`);
  }
});

test("a job that keeps failing waits 0, 2 and 5 seconds, then gives up", () => {
  const waits: number[] = [];

  for (let attempt: Attempt | undefined = firstAttempt; attempt; ) {
    waits.push(attempt.waitMs);
    attempt = nextAttempt(attempt, "failed");
  }

  assert.deepEqual(waits, [0, 2000, 5000]);
});

test("a save that finds its claim taken by another runner is lost, writes nothing and stops", () => {
  // The save's update matches only while report_started_at is still the job's own claim.
  assert.equal(saveOutcome(1), "written");
  assert.equal(saveOutcome(0), "lost");
  assert.equal(nextAttempt(firstAttempt, saveOutcome(0)), undefined);
});
