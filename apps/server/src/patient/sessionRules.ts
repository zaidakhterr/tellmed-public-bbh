/**
 * How long a patient's sign-in lasts. The texted link is short-lived and may be opened more than
 * once while it is good (a message app fetches it for its preview before the person taps it);
 * opening it starts a session of its own, which lasts 90 days and moves on with use.
 */
const minute = 60 * 1000;
const day = 24 * 60 * minute;

/** A link from `/start` is good this long after it was made. */
export const linkMinutes = 30;

/** A session ends this long after it started or was last renewed. */
export const sessionDays = 90;

/** A use this long after the last renewal pushes the session's end out again. */
export const renewAfterMs = day;

/**
 * A patient keeps this many sessions (phones and browsers signed in at once). One more ends the
 * oldest, so a link opened again and again can't fill the table.
 */
export const sessionsKept = 10;

export function linkExpiry(madeAt: Date, minutes: number = linkMinutes): Date {
  return new Date(madeAt.getTime() + minutes * minute);
}

export function sessionExpiry(from: Date): Date {
  return new Date(from.getTime() + sessionDays * day);
}

/** A link row: `good` signs in, `expired` sends the patient back to the call screen. */
export function linkState(
  link: { expiresAt: Date } | undefined,
  now: Date,
): "good" | "expired" | "unknown" {
  if (!link) return "unknown";

  return link.expiresAt.getTime() > now.getTime() ? "good" : "expired";
}

/** Whether a session row still signs its patient in. */
export function sessionGood(session: { expiresAt: Date } | undefined, now: Date): boolean {
  return session !== undefined && session.expiresAt.getTime() > now.getTime();
}

/** Whether this use renews the session: it is good and its last renewal is over a day old. */
export function shouldRenew(session: { expiresAt: Date; lastSeenAt: Date }, now: Date): boolean {
  return sessionGood(session, now) && now.getTime() - session.lastSeenAt.getTime() > renewAfterMs;
}
