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
import { errorAnswer, errorLogLine } from "../errorAnswer.ts";
import { errorClass } from "./logSafe.ts";

export function quietError(error: Error, c: Context): Response {
  if (error instanceof PartnerNotConfigured) {
    // The same 503 as everywhere (errorAnswer.ts): the client learns nothing of the partner.
    console.error(errorLogLine(c.req.method, c.req.routePath, error));

    const answer = errorAnswer(error);

    return c.json(answer.body, answer.status);
  }

  if (error instanceof HTTPException) return error.getResponse();

  console.error(`${c.req.method} ${c.req.routePath} failed: ${errorClass(error)}`);

  return c.json({ error: "the request failed" }, 500);
}
