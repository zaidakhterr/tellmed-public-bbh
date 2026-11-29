import { PartnerNotConfigured } from "@tellmed/partners";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { errorClass } from "./intake/logSafe.ts";

export type ErrorAnswer = {
  status: ContentfulStatusCode;
  body: { error: string; code?: string };
};

/**
 * What the client learns from an error no route handled. Never the error's own message: a
 * database error names columns, values and encodings. Hono's own refusals (a body that is not
 * JSON) keep their status (under 500) and words; a value Postgres can't take (a NUL byte, a date out of its
 * range: SQLSTATE class 22) is the client's mistake, a 400; a partner without keys is a 503 that
 * says only that the service is not available now (which partner and which variable go to the
 * log, `errorLogLine`); anything else is a 500.
 */
export function errorAnswer(error: Error): ErrorAnswer {
  if (error instanceof PartnerNotConfigured) {
    return { status: 503, body: { error: "service not available right now", code: "unavailable" } };
  }

  if (error instanceof HTTPException && error.status < 500) {
    return { status: error.status, body: { error: error.message || "bad request" } };
  }

  const code = "code" in error ? String(error.code) : "";

  if (error.name === "PostgresError" && code.startsWith("22")) {
    return { status: 400, body: { error: "invalid input" } };
  }

  return { status: 500, body: { error: "internal error" } };
}

/** An error's code when it is a short plain token (a SQLSTATE, `ECONNRESET`), else nothing. */
function safeCode(error: Error): string | undefined {
  const code = "code" in error ? String(error.code) : "";

  return /^[A-Za-z0-9_]{1,32}$/.test(code) ? code : undefined;
}

/**
 * The log line for an error no route handled: method, route, the error's class and its code,
 * never its message or the object (a database error can quote a value, a model error the
 * patient's words, a client error a key). For a partner without keys, which partner and which
 * variables are missing (names only, never values).
 */
export function errorLogLine(method: string, route: string, error: Error): string {
  const head = `${method} ${route} failed: ${errorClass(error)}`;

  if (error instanceof PartnerNotConfigured) {
    return `${head} ${error.partner}, missing ${error.missing.join(", ")}`;
  }

  const code = safeCode(error);

  return code ? `${head} ${code}` : head;
}
