/**
 * What a clinic page holds after one answer, pure so it is unit-tested. An answer that refuses
 * the account (401, 403, 404) drops whatever patient data the page held at once; only a network
 * error or a server failure keeps what is on screen.
 */

/** Why a load came back without data: signed out (401), not this account's (403, 404), or a failure. */
export type Refusal = "signed-out" | "missing" | "failed";

export function refusalOf(status: number): Refusal {
  if (status === 401) return "signed-out";

  if (status === 403 || status === 404) return "missing";

  return "failed";
}

/** `sent` numbers the requests of one key in the order they went out, from 1. */
export type Polled<T> = { key: string; data: T | Refusal; sent: number };

/**
 * The page's state after `next` arrived for `key`, the answer to request number `sent`. An answer
 * to an older request than the one shown is dropped (it may come from before the account's scope
 * narrowed). A failure keeps the same key's data; a refusal replaces it, and a new key starts over.
 */
export function nextPolled<T>(
  previous: Polled<T> | undefined,
  key: string,
  next: T | Refusal,
  sent: number,
): Polled<T> {
  const sameKey = previous?.key === key;

  if (sameKey && previous.sent > sent) return previous;

  if (next === "failed" && sameKey && !isRefusal(previous.data)) return previous;

  return { key, data: next, sent };
}

export function isRefusal<T>(data: T | Refusal): data is Refusal {
  return data === "signed-out" || data === "missing" || data === "failed";
}
