/**
 * The request limits `app.ts` puts in front of every `/api/*` route, and the two a route applies
 * itself (voice tokens, failed logins). The rule is pure (`rateLimit.ts`); this file only reads
 * the request and answers a refusal.
 */
import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import {
  addressHeader,
  clientAddress,
  createLimiter,
  type Limit,
  limitsOn,
  rateLimits,
} from "./rateLimit.ts";

/**
 * The address a request came from: the header `CLIENT_ADDRESS_HEADER` names (set by the proxy in
 * front), else the socket's. Without the variable no header is believed.
 */
export function addressOf(c: Context): string {
  let socket: string | undefined;

  try {
    socket = getConnInfo(c).remote.address;
  } catch {
    // `app.request()` in the tests has no Node socket: every such request shares one key.
    socket = undefined;
  }

  const header = addressHeader(process.env.CLIENT_ADDRESS_HEADER);

  return clientAddress(header ? c.req.header(header) : undefined, socket);
}

type Limiter = ReturnType<typeof createLimiter>;

/** One limiter per rule, each built on first use from the table as it stands then. */
const limiters = new Map<keyof typeof rateLimits, Limiter>();

function limiter(rule: keyof typeof rateLimits): Limiter {
  const existing = limiters.get(rule);

  if (existing) return existing;

  const limit: Limit = rateLimits[rule];
  const made = createLimiter(limit);

  limiters.set(rule, made);

  return made;
}

/** The 429 answer, with `Retry-After`. */
export function tooMany(c: Context, rule: string, retryAfterSeconds: number) {
  console.warn(`rate limited: ${rule}`);
  c.header("Retry-After", String(retryAfterSeconds));

  return c.json({ error: "too many requests, try again later", code: "rate_limited" }, 429);
}

type TooMany = ReturnType<typeof tooMany>;

/** Counts one request against `rule` for `key`; a 429 answer when it is over the limit. */
export function overLimit(c: Context, rule: keyof typeof rateLimits, key: string) {
  if (!limitsOn(process.env.RATE_LIMITS)) return undefined;

  const verdict = limiter(rule).take(key, Date.now());

  return verdict.ok ? undefined : tooMany(c, rule, verdict.retryAfterSeconds);
}

/** The longest email address (RFC 5321's path limit); a longer one is cut in a limiter key. */
export const maxEmailLength = 254;

/**
 * Failed staff logins per address and email (password guessing). `begin` counts the attempt
 * before the password is verified (so many requests at once can't all pass the check) and
 * answers 429 when the key is over its limit; `succeeded` gives the attempt back, so a right
 * password costs nothing and a venue full of people signing in to the same demo account is not
 * held back. `begin` answers the time the attempt was counted at, for `succeeded`.
 */
export const loginFailures = {
  key: (c: Context, email: string) =>
    `${addressOf(c)} ${email.trim().toLowerCase().slice(0, maxEmailLength)}`,
  begin(c: Context, email: string): { refused: TooMany } | { at: number | undefined } {
    if (!limitsOn(process.env.RATE_LIMITS)) return { at: undefined };

    const at = Date.now();
    const verdict = limiter("staffLoginFailures").take(loginFailures.key(c, email), at);

    if (!verdict.ok) {
      return { refused: tooMany(c, "staffLoginFailures", verdict.retryAfterSeconds) };
    }

    return { at };
  },
  succeeded(c: Context, email: string, at: number | undefined) {
    if (at !== undefined) limiter("staffLoginFailures").release(loginFailures.key(c, email), at);
  },
};

/**
 * Report jobs a clinic's page restarts (`GET /api/clinic/appointments/:id`), per intake. The claim
 * already keeps it to one a minute (`claimReport`); this caps a report that keeps failing at six
 * restarts an hour, however often the page is read. Not a request limit (the page still answers),
 * so `RATE_LIMITS=off` leaves it on.
 */
export const reportRetryLimit: Limit = { limit: 6, windowMs: 60 * 60_000 };

const reportRetries = createLimiter(reportRetryLimit);

/** Whether a clinic's page may restart this intake's report job now. */
export function reportRetryAllowed(intakeId: string, now = Date.now()): boolean {
  return reportRetries.take(intakeId, now).ok;
}

/** The rule for a request by method and path, before any route runs. */
export function ruleFor(method: string, path: string): keyof typeof rateLimits | undefined {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(method.toUpperCase())) return undefined;

  if (path === "/api/patient/start") return "patientStart";

  if (path === "/api/clinic/login") return "staffLogin";

  if (path === "/api/clinic/demo-login") return "demoLogin";

  // Limited per session in routes/voice.ts.
  if (path === "/api/voice/token") return undefined;

  return "writes";
}

/** The per-address limits, by method and path. */
export const addressLimits = createMiddleware(async (c, next) => {
  const rule = ruleFor(c.req.method, c.req.path);

  return (rule && overLimit(c, rule, addressOf(c))) || next();
});
