/**
 * One turn at a time per intake, in this process. A streamed turn goes on after
 * the browser stopped listening, so whatever comes next for the same intake (the
 * patient's next words, the screen's reload after a broken stream, the finish or
 * a booking) waits until that turn is saved. Waiting is bounded: once the wait
 * limit passes, the next turn is refused (`busy`), never run alongside the one
 * still going, and the one still going stays the one later turns wait for.
 * Several server instances are kept apart by the advisory lock in `turnLock.ts`.
 */
const running = new Map<string, Promise<void>>();

/** The longest a turn waits for the one before it. */
export const waitLimitMs = 20_000;

/** A turn refused because the one before it is still running past the wait limit. */
export const busy = { refused: "busy" } as const;

export type Busy = typeof busy;

/** Whether `work` ended within `limitMs` (it may fail; ending is what counts). */
function endsWithin(work: Promise<void> | undefined, limitMs: number): Promise<boolean> {
  if (!work) return Promise.resolve(true);

  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), limitMs);

    timer.unref();
    void work.finally(() => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}

const ignore = () => {};

/**
 * Runs `work` once the intake's previous turn here has ended, and holds the
 * intake until it ends. When the previous turn is still running after
 * `limitMs`, `work` never runs and the answer is `busy`.
 */
export function oneAtATime<Result>(
  intakeId: string,
  work: () => Promise<Result>,
  limitMs = waitLimitMs,
): Promise<Result | Busy> {
  const previous = running.get(intakeId);
  const admitted = endsWithin(previous, limitMs);
  const run = admitted.then((ok): Promise<Result | Busy> => (ok ? work() : Promise.resolve(busy)));

  // Refused, the intake is still held by the turn before: that stays what the next one waits for.
  const held = admitted.then((ok) =>
    ok || !previous ? run.then(ignore, ignore) : previous.then(ignore, ignore),
  );

  running.set(intakeId, held);
  void held.then(() => {
    if (running.get(intakeId) === held) running.delete(intakeId);
  });

  return run;
}

/** Whether a turn's answer is the refusal. */
export function isBusy<Result>(result: Result | Busy): result is Busy {
  return result === busy;
}

/** Resolves once no turn of the intake is running here (or after the wait limit). */
export async function settled(intakeId: string, limitMs = waitLimitMs): Promise<void> {
  await endsWithin(running.get(intakeId), limitMs);
}
