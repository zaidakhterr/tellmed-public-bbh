/**
 * The doctor's report as a job: owed once an intake is completed, claimed by
 * one runner at a time, tried up to three times, then written or given up
 * (the clinic's page asks again). The claim statement in `queries.ts` is the
 * lock (`report_started_at`, stale after a minute); nothing here repeats it.
 */
import { errorClass } from "./logSafe.ts";
import { writeReport } from "./model.ts";
import { claimReport, listTurns, markCompleted, type ReportJob, saveReport } from "./queries.ts";
import { type Attempt, type AttemptOutcome, firstAttempt, nextAttempt } from "./reportJob.ts";

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** One try: the report written and saved, or the failure logged. */
async function writeOnce(
  intakeId: string,
  job: ReportJob,
  attempt: Attempt,
): Promise<AttemptOutcome> {
  try {
    const turns = await listTurns(intakeId);
    const { report, summary } = await writeReport(turns, job.facts, job.clinicLanguage);
    const outcome = await saveReport(intakeId, job.claim, report, summary);

    if (outcome === "lost") console.warn(`report for intake ${intakeId}: claim lost, not saved`);

    return outcome;
  } catch (error) {
    // The error's class only: a model error carries the prompt, so the patient's words.
    console.error(
      `report for intake ${intakeId} failed (attempt ${attempt.number}): ${errorClass(error instanceof Error ? error : undefined)}`,
    );

    return "failed";
  }
}

/** Write and save the report; the claim keeps it to one job at a time. */
async function runReport(intakeId: string, completedBefore = 0): Promise<void> {
  const job = await claimReport(intakeId, completedBefore);

  if (!job) return;

  for (let attempt: Attempt | undefined = firstAttempt; attempt; ) {
    await pause(attempt.waitMs);
    attempt = nextAttempt(attempt, await writeOnce(intakeId, job, attempt));
  }
}

function inBackground(intakeId: string, completedBefore?: number): void {
  void runReport(intakeId, completedBefore).catch((error) =>
    console.error(
      `report for intake ${intakeId} failed: ${errorClass(error instanceof Error ? error : undefined)}`,
    ),
  );
}

/**
 * Close the intake and write the doctor's report in the background, so
 * nobody waits for it. Safe to call again and at once: only one report job
 * runs, and an existing report is kept.
 */
export async function closeAndReport(intakeId: string): Promise<void> {
  await markCompleted(intakeId);
  inBackground(intakeId);
}

/** The clinic opened an intake completed over a minute ago without a report: try again. */
export function retryStuckReport(intakeId: string): void {
  inBackground(intakeId, 60);
}
