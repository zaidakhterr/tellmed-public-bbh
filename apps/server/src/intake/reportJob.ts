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

/** The attempt after this one: none once the report is written or the last one failed. */
export function nextAttempt(attempt: Attempt, outcome: "written" | "failed"): Attempt | undefined {
  const waitMs = waits[attempt.number];

  if (outcome === "written" || waitMs === undefined) return undefined;

  return { number: attempt.number + 1, waitMs };
}
