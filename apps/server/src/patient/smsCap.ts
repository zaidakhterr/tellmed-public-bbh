/** How many sign-in texts may go out: per phone number and per clinic, each within its window. */
export type SmsLimits = {
  perNumber: number;
  perNumberMs: number;
  total: number;
  totalMs: number;
};

/** Three texts to one number in ten minutes, sixty from a clinic in an hour: enough for a demo, not for abuse. */
export const smsLimits: SmsLimits = {
  perNumber: 3,
  perNumberMs: 10 * 60_000,
  total: 60,
  totalMs: 60 * 60_000,
};

/**
 * What the database counted before this text: the sign-in links made for this number within
 * `perNumberMs` and for the clinic within `totalMs` (`patient/linkStore.ts` counts them in the
 * transaction that adds the new link, so two server processes can't both pass).
 */
export type SmsCounts = { toNumber: number; total: number };

/**
 * Whether one more text may go out, so a public page can't be used to text a stranger over and
 * over or to empty the account. A link that was not texted is not made at all (unless it is
 * shown on screen), so the rows counted are the texts tried.
 */
export function smsAllowed(counts: SmsCounts, limits: SmsLimits = smsLimits): boolean {
  return counts.toNumber < limits.perNumber && counts.total < limits.total;
}
