/**
 * One turn at a time per intake across server instances: a Postgres advisory
 * lock keyed by the intake, held in a transaction for as long as the turn's
 * work runs, so it goes when the turn ends or its connection dies. The turn's
 * own queries run on other connections of the pool. The in-process queue
 * (`inflight.ts`) still orders turns here, so in one process the lock is never
 * contended; it only waits for a turn of the same intake on another instance,
 * and refuses (`busy`) after the wait limit rather than run alongside it.
 *
 * Each held lock keeps one of the pool's ten connections, so at most
 * `holdersAtOnce` turns hold one at a time in this process; the rest wait here
 * for a free place (also bounded), leaving the pool room for their queries.
 */
import { withSql } from "@tellmed/partners/postgres";
import { type Busy, busy, oneAtATime, waitLimitMs } from "./inflight.ts";

export const holdersAtOnce = 5;

const retryMs = 100;

let holders = 0;
const waiting: (() => void)[] = [];

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A place among the lock holders, within `limitMs`; false when none came free. */
async function place(limitMs: number): Promise<boolean> {
  if (holders < holdersAtOnce) {
    holders += 1;

    return true;
  }

  return new Promise((resolve) => {
    const take = () => {
      clearTimeout(timer);
      holders += 1;
      resolve(true);
    };

    const timer = setTimeout(() => {
      waiting.splice(waiting.indexOf(take), 1);
      resolve(false);
    }, limitMs);

    waiting.push(take);
  });
}

function leave(): void {
  holders -= 1;
  waiting.shift()?.();
}

/** Runs `work` holding the intake's advisory lock, or answers `busy` when it can't be had in time. */
export async function underTurnLock<Result>(
  intakeId: string,
  work: () => Promise<Result>,
  limitMs = waitLimitMs,
): Promise<Result | Busy> {
  const started = Date.now();

  if (!(await place(limitMs))) return busy;

  try {
    return await withSql((sql) =>
      sql.begin(async (tx) => {
        const key = `intake:${intakeId}`;

        for (;;) {
          const [row] = await tx<{ locked: boolean }[]>`
            select pg_try_advisory_xact_lock(hashtextextended(${key}, 0)) as locked`;

          if (row?.locked) return work();

          if (Date.now() - started >= limitMs) return busy;
          await pause(retryMs);
        }
      }),
    );
  } finally {
    leave();
  }
}

/** The intake's turn: after the one before it here (`oneAtATime`), under its lock across instances. */
export function exclusive<Result>(
  intakeId: string,
  work: () => Promise<Result>,
): Promise<Result | Busy> {
  return oneAtATime(intakeId, () => underTurnLock(intakeId, work));
}
