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

/** Counts one request against `rule` for `key`; a 429 answer when it is over the limit. */
export function overLimit(c: Context, rule: keyof typeof rateLimits, key: string) {
  if (!limitsOn(process.env.RATE_LIMITS)) return undefined;

  const verdict = limiter(rule).take(key, Date.now());

  return verdict.ok ? undefined : tooMany(c, rule, verdict.retryAfterSeconds);
}

/**
 * Failed staff logins per address and email (password guessing). `check` before the password
 * is verified, `fail` after a wrong one; a right password costs nothing here, so a venue full of
 * people signing in to the same demo account is not held back.
 */
export const loginFailures = {
  key: (c: Context, email: string) => `${addressOf(c)} ${email.trim().toLowerCase()}`,
  check(c: Context, email: string) {
    if (!limitsOn(process.env.RATE_LIMITS)) return undefined;

    const verdict = limiter("staffLoginFailures").blocked(loginFailures.key(c, email), Date.now());

    return verdict.ok ? undefined : tooMany(c, "staffLoginFailures", verdict.retryAfterSeconds);
  },
  fail(c: Context, email: string) {
    limiter("staffLoginFailures").hit(loginFailures.key(c, email), Date.now());
  },
};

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
