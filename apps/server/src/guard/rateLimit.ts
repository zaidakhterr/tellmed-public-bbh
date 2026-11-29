/**
 * Request limits for one server process: a sliding window per key (an address, an account),
 * in memory, in the style of `patient/smsCap.ts`. Pure (the caller passes the time), so it is
 * tested without a server.
 */

export type Limit = { limit: number; windowMs: number };

const tenMinutes = 10 * 60_000;

/**
 * Every limit in one table, so one can be raised in a hurry. Generous on purpose: a whole venue
 * can share one address, and the project's own browser drives hit these routes many times.
 */
/**
 * Per-address numbers are sized for a room of people behind one address using the demo at once
 * (about 300 writes a minute in all), not for one visitor.
 */
export const rateLimits = {
  /** `POST /api/patient/start`, per address. */
  patientStart: { limit: 120, windowMs: tenMinutes },
  /**
   * `POST /api/clinic/login`, per address, every attempt. Generous on purpose: a whole venue
   * (a jury, a team, the browser checks) shares one address; guessing is held by the next line.
   */
  staffLogin: { limit: 120, windowMs: tenMinutes },
  /** `POST /api/clinic/login`, per address and email, failed attempts only (password guessing). */
  staffLoginFailures: { limit: 8, windowMs: tenMinutes },
  /** `POST /api/clinic/demo-login`, per address. */
  demoLogin: { limit: 300, windowMs: tenMinutes },
  /**
   * `POST /api/voice/token`, per signed-in patient or staff member. The browser takes one token
   * for the microphone and one for every reply it speaks, so a brisk voice intake needs one
   * every 10 s or so; 120 leaves room for that and still caps one session's use of the speech
   * capacity.
   */
  voiceToken: { limit: 120, windowMs: tenMinutes },
  /** Every other write under `/api/`, per address. */
  writes: { limit: 3000, windowMs: tenMinutes },
} satisfies Record<string, Limit>;

/** Keys one limiter keeps at most; past it the least recently used go first. */
export const maxKeys = 20_000;

export type Verdict = { ok: true } | { ok: false; retryAfterSeconds: number };

/**
 * A sliding window per key. `take(key, now)` counts a request and says whether it may go on
 * (a refused request is not counted); `blocked` and `hit` do the two halves apart, for a limit
 * that counts only some outcomes (failed logins). Keys whose window has passed are dropped, and
 * no more than `keys` are ever kept.
 */
export function createLimiter({ limit, windowMs }: Limit, keys = maxKeys) {
  // Map order is the order of each key's latest hit, so the front holds the stalest keys.
  const hits = new Map<string, number[]>();

  function recent(key: string, now: number): number[] {
    const times = (hits.get(key) ?? []).filter((at) => at > now - windowMs);

    if (times.length === 0) hits.delete(key);
    else hits.set(key, times);

    return times;
  }

  function sweep(now: number) {
    for (const [key, times] of hits) {
      if ((times.at(-1) ?? 0) > now - windowMs) break;

      hits.delete(key);
    }
  }

  function blocked(key: string, now: number): Verdict {
    sweep(now);

    const times = recent(key, now);

    if (times.length < limit) return { ok: true };

    const freeAt = (times[times.length - limit] ?? now) + windowMs;

    return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((freeAt - now) / 1000)) };
  }

  function hit(key: string, now: number) {
    const times = recent(key, now);

    hits.delete(key);
    hits.set(key, [...times, now]);

    for (const [stale] of hits) {
      if (hits.size <= keys) break;

      hits.delete(stale);
    }
  }

  return {
    blocked,
    hit,
    take(key: string, now: number): Verdict {
      const verdict = blocked(key, now);

      if (verdict.ok) hit(key, now);

      return verdict;
    },
    /** How many keys are kept, for the tests. */
    size: () => hits.size,
  };
}

/** `RATE_LIMITS=off` switches every limit off. */
export function limitsOn(setting: string | undefined): boolean {
  return setting?.trim().toLowerCase() !== "off";
}

/**
 * The name of the header a proxy in front of the server writes the client's address into, from
 * `CLIENT_ADDRESS_HEADER` (`CF-Connecting-IP` behind Cloudflare). Unset or not a header name:
 * none, and the socket's address counts. A client can send any header, so the server believes
 * one only when the deployment says a proxy sets it and nothing reaches the server past it.
 */
export function addressHeader(setting: string | undefined): string | undefined {
  const name = setting?.trim().toLowerCase() ?? "";

  return /^[a-z0-9-]{1,64}$/.test(name) ? name : undefined;
}

/**
 * The client's address: the proxy's header when the deployment names one and it has a value,
 * else the socket's. Cut to 64 characters, so a key can't be made huge.
 */
export function clientAddress(fromProxy: string | undefined, socket: string | undefined) {
  const address = fromProxy?.trim() || socket || "unknown";

  return address.slice(0, 64);
}
