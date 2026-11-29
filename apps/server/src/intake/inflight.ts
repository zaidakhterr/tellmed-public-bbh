/**
 * One turn at a time per intake, in this process. A streamed turn goes on after
 * the browser stopped listening, so whatever comes next for the same intake (the
 * patient's next words, or the screen's reload after a broken stream) waits until
 * that turn is saved. Waiting is bounded, so a hung model call never blocks an
 * intake for good. One process only: several server instances would need a lock
 * in the database.
 */
const running = new Map<string, Promise<void>>();

/** The longest a turn waits for the one before it. */
export const waitLimitMs = 20_000;

function bounded(work: Promise<void> | undefined, limitMs: number): Promise<void> {
  if (!work) return Promise.resolve();

  return new Promise((resolve) => {
    const timer = setTimeout(resolve, limitMs);

    timer.unref();
    void work.finally(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

/** Runs `work` once the intake's previous turn here has ended, and holds the intake until it ends. */
export function oneAtATime<Result>(
  intakeId: string,
  work: () => Promise<Result>,
  limitMs = waitLimitMs,
): Promise<Result> {
  const run = bounded(running.get(intakeId), limitMs).then(work);

  const held = run.then(
    () => {},
    () => {},
  );

  running.set(intakeId, held);
  void held.then(() => {
    if (running.get(intakeId) === held) running.delete(intakeId);
  });

  return run;
}

/** Resolves once no turn of the intake is running here (or after the wait limit). */
export function settled(intakeId: string, limitMs = waitLimitMs): Promise<void> {
  return bounded(running.get(intakeId), limitMs);
}
