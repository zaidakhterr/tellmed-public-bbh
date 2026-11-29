import { PartnerNotConfigured } from "@tellmed/partners";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";

export type ErrorAnswer = {
  status: ContentfulStatusCode;
  body: { error: string; partner?: string; missing?: string[] };
};

/**
 * What the client learns from an error no route handled. Never the error's own message: a
 * database error names columns, values and encodings. Hono's own refusals (a body that is not
 * JSON) keep their status (under 500) and words; a value Postgres can't take (a NUL byte, a date out of its
 * range: SQLSTATE class 22) is the client's mistake, a 400; anything else is a 500.
 */
export function errorAnswer(error: Error): ErrorAnswer {
  if (error instanceof PartnerNotConfigured) {
    return {
      status: 503,
      body: { error: error.message, partner: error.partner, missing: error.missing },
    };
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
