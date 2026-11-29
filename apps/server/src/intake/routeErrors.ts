/**
 * The error handler of the conversation's and booking's routes. The app's own
 * handler prints the whole error and answers its message; a model error's
 * message and body can quote the prompt, so the patient's words. Here an
 * error is logged by its class only and answers a fixed line. A missing key
 * still answers 503, as everywhere.
 */
import { PartnerNotConfigured } from "@tellmed/partners";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { errorClass } from "./logSafe.ts";

export function quietError(error: Error, c: Context): Response {
  if (error instanceof PartnerNotConfigured) {
    return c.json({ error: error.message, partner: error.partner, missing: error.missing }, 503);
  }

  if (error instanceof HTTPException) return error.getResponse();

  console.error(`${c.req.method} ${c.req.routePath} failed: ${errorClass(error)}`);

  return c.json({ error: "the request failed" }, 500);
}
