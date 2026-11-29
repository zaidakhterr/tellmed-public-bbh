import { zValidator } from "@hono/zod-validator";
import type { Context } from "hono";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import {
  finishIntake,
  type Refused,
  skipBodyMap,
  type TurnResult,
  takeTurn,
  viewIntake,
} from "../intake/conversation.ts";
import { type Language, languageSchema } from "../intake/facts.ts";
import { isBusy } from "../intake/inflight.ts";
import { intakeLimits, limitLines } from "../intake/limits.ts";
import { errorClass } from "../intake/logSafe.ts";
import { quietError } from "../intake/routeErrors.ts";
import { type PatientEnv, requirePatient } from "../session.ts";

const byId = z.object({ id: z.uuid() });

const viewQuery = z.object({ language: languageSchema.optional() });

// The length limit is checked in the route (`tooLong`), so it answers 413 with a worded line.
const turnBody = z.object({
  text: z.string().trim().min(1),
  language: languageSchema.optional(),
  /** The patient pressed Done on the body picture. */
  marked: z.boolean().optional(),
  /** The patient kept talking: `text` is the rest of their last turn, and the reply to it was never said. */
  continues: z.boolean().optional(),
});

const notFound = { error: "intake not found" } as const;

const busyAnswer = {
  error: "the intake's previous turn is still running",
  reason: "busy",
} as const;

/** A request body far past any turn, refused before it is read whole. */
const turnBodyLimit = bodyLimit({
  maxSize: 32 * 1024,
  onError: (c) => c.json({ error: "turn too long", reason: "too_long" }, 413),
});

/** A turn over `intakeLimits.turnChars`: 413 with the line in the patient's language. */
function tooLong(c: Context, text: string, language: Language | undefined) {
  if (text.length <= intakeLimits.turnChars) return undefined;

  return c.json(
    { error: "turn too long", reason: "too_long", say: limitLines.too_long[language ?? "en"] },
    413,
  );
}

/** A turn that did not run: 409 when busy or at the turn cap, 413 when too long. */
function refusal(c: Context, refused: Refused) {
  if (isBusy(refused)) return c.json(busyAnswer, 409);

  return c.json(
    { error: "turn refused", reason: refused.refused, say: refused.say },
    refused.refused === "too_long" ? 413 : 409,
  );
}

/**
 * One line of the streamed turn: `text` is the whole provisional line so far
 * (never saved, never spoken), `final` is the same answer as `POST /:id/turn`,
 * `error` means the turn failed (the screen reloads the intake).
 */
export type TurnEvent =
  | { type: "text"; text: string }
  | ({ type: "final" } & TurnResult)
  | { type: "error"; error: string };

/**
 * A newline-delimited JSON stream the turn writes into without ever waiting for
 * the reader. It is open until the turn ends it or the browser goes; after
 * that events are dropped and the turn runs on. Events sent before the response
 * is returned wait in the stream's own queue.
 */
function eventStream() {
  const encoder = new TextEncoder();
  let output: ReadableStreamDefaultController<Uint8Array> | undefined;

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      output = controller;
    },
    cancel() {
      output = undefined;
    },
  });

  function send(event: TurnEvent) {
    try {
      output?.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
    } catch {
      output = undefined;
    }
  }

  function end() {
    try {
      output?.close();
    } catch {
      // Already closed by the reader.
    }

    output = undefined;
  }

  return { body, send, end };
}

/** The conversation: turns, emergency checks, the report (task 4). Patients only, their own intake. */
export const intake = new Hono<PatientEnv>()
  .use(requirePatient)
  .get("/:id", zValidator("param", byId), zValidator("query", viewQuery), async (c) => {
    const { id } = c.req.valid("param");
    const view = await viewIntake(c.var.patient.id, id, c.req.valid("query").language);

    if (!view) return c.json(notFound, 404);

    return c.json(view);
  })
  .post(
    "/:id/turn",
    turnBodyLimit,
    zValidator("param", byId),
    zValidator("json", turnBody),
    async (c) => {
      const { id } = c.req.valid("param");
      const body = c.req.valid("json");
      const long = tooLong(c, body.text, body.language);

      if (long) return long;

      const result = await takeTurn(c.var.patient.id, id, body);

      if (!result) return c.json(notFound, 404);

      if ("refused" in result) return refusal(c, result);

      return c.json(result);
    },
  )
  // The same turn, streamed: the agent's line shows while it is made. The turn is
  // finished and saved even when the browser stops reading.
  .post(
    "/:id/turn/stream",
    turnBodyLimit,
    zValidator("param", byId),
    zValidator("json", turnBody),
    async (c) => {
      const { id } = c.req.valid("param");
      const body = c.req.valid("json");
      const long = tooLong(c, body.text, body.language);

      if (long) return long;

      const events = eventStream();
      let started = () => {};

      const ready = new Promise<"started">((resolve) => {
        started = () => resolve("started");
      });

      const turn = takeTurn(c.var.patient.id, id, body, {
        started,
        text: (text) => events.send({ type: "text", text }),
      });

      turn.then(
        (result) => {
          if (result && !("refused" in result)) events.send({ type: "final", ...result });
          events.end();
        },
        (error: Error) => {
          // The class only: a model error can quote the prompt, so the patient's words.
          console.error(`streamed turn for intake ${id} failed: ${errorClass(error)}`);
          events.send({ type: "error", error: "the turn failed" });
          events.end();
        },
      );

      // Not the patient's intake, or refused before it started: a plain answer, as unstreamed.
      const first = await Promise.race([ready, turn]);

      if (first === undefined) return c.json(notFound, 404);

      if (first !== "started" && "refused" in first) return refusal(c, first);

      return c.body(events.body, 200, {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      });
    },
  )
  // The body picture was closed without a pin: the agent asks once more, then carries on.
  .post(
    "/:id/body-skipped",
    zValidator("param", byId),
    zValidator("json", z.object({ language: languageSchema.optional() })),
    async (c) => {
      const { id } = c.req.valid("param");
      const result = await skipBodyMap(c.var.patient.id, id, c.req.valid("json").language);

      if (!result) return c.json(notFound, 404);

      if (isBusy(result)) return c.json(busyAnswer, 409);

      return c.json(result);
    },
  )
  .post("/:id/finish", zValidator("param", byId), async (c) => {
    const { id } = c.req.valid("param");

    const finished = await finishIntake(c.var.patient.id, id);

    if (!finished) return c.json(notFound, 404);

    if (isBusy(finished)) return c.json(busyAnswer, 409);

    return c.json({ ok: true });
  })
  // Errors are logged by class only: a model error can quote the patient's words.
  .onError(quietError);
