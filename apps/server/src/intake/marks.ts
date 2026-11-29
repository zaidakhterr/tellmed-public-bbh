/**
 * `marked: true` on a turn is the patient's word that the body picture has a mark. The server
 * believes it only when the intake really has a pin or a line; otherwise the turn goes on as if
 * the flag were absent. The browser sends Done right after the last tap, so that tap's save may
 * still be on its way: the count is asked again a few times over about a second before the flag
 * is dropped. A turn without the flag asks nothing. Pure apart from the two functions it is given,
 * so it is tested without Postgres or a clock.
 */

/** Waits before each count: at once, then twice more, about a second in all. */
export const markChecks = [0, 300, 700] as const;

export type MarkCheck = {
  /** The intake's pins and lines, counted now. */
  count: () => Promise<number>;
  wait: (ms: number) => Promise<void>;
};

export async function confirmMarked(
  claimed: boolean | undefined,
  check: MarkCheck,
): Promise<boolean> {
  if (claimed !== true) return false;

  for (const ms of markChecks) {
    if (ms > 0) await check.wait(ms);

    if ((await check.count()) > 0) return true;
  }

  return false;
}
