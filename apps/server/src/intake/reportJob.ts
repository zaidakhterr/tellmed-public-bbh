/**
 * The report job's states, pure. A report is `owed` once the intake is
 * completed and none is stored; whether an owed one is being written right now
 * or its runner died is known only to the claim statement (the lock), so it is
 * not a state here. A claimed job is a run of attempts.
 */
import type { IntakeStatus } from "./stage.ts";

export type ReportPhase = "none" | "owed" | "written";

/** An emergency or an open intake gets no report. */
export function reportPhase(status: IntakeStatus, hasReport: boolean): ReportPhase {
  if (hasReport) return "written";

  return status === "completed" ? "owed" : "none";
}

/** One try at writing the report, after `waitMs`. */
export type Attempt = { number: number; waitMs: number };

/** The wait before each attempt; after the last failure the job gives up. */
const waits = [0, 2000, 5000];

export const firstAttempt: Attempt = { number: 1, waitMs: 0 };

/**
 * What a save did: `written` while the job still held its claim, `lost` when
 * the claim had gone stale and another runner took it (nothing is written).
 */
export type SaveOutcome = "written" | "lost";

/** The conditional save's updated rows as an outcome. */
export function saveOutcome(updatedRows: number): SaveOutcome {
  return updatedRows > 0 ? "written" : "lost";
}

/** An attempt's end: saved, lost its claim, or failed (the model or the database). */
export type AttemptOutcome = SaveOutcome | "failed";

/**
 * The attempt after this one: none once the report is written, once the claim
 * is lost (the runner that holds it now writes the report), or after the last failure.
 */
export function nextAttempt(attempt: Attempt, outcome: AttemptOutcome): Attempt | undefined {
  const waitMs = waits[attempt.number];

  if (outcome !== "failed" || waitMs === undefined) return undefined;

  return { number: attempt.number + 1, waitMs };
}
