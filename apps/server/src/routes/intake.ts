import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import {
  finishIntake,
  skipBodyMap,
  type TurnResult,
  takeTurn,
  viewIntake,
} from "../intake/conversation.ts";
import { languageSchema } from "../intake/facts.ts";
import { type PatientEnv, requirePatient } from "../session.ts";

const byId = z.object({ id: z.uuid() });

const viewQuery = z.object({ language: languageSchema.optional() });

const turnBody = z.object({
  text: z.string().trim().min(1).max(2000),
  language: languageSchema.optional(),
  /** The patient pressed Done on the body picture. */
  marked: z.boolean().optional(),
  /** The patient kept talking: `text` is the rest of their last turn, and the reply to it was never said. */
  continues: z.boolean().optional(),
});

const notFound = { error: "intake not found" } as const;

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
  .post("/:id/turn", zValidator("param", byId), zValidator("json", turnBody), async (c) => {
    const { id } = c.req.valid("param");
    const result = await takeTurn(c.var.patient.id, id, c.req.valid("json"));

    if (!result) return c.json(notFound, 404);

    return c.json(result);
  })
  // The same turn, streamed: the agent's line shows while it is made. The turn is
  // finished and saved even when the browser stops reading.
  .post("/:id/turn/stream", zValidator("param", byId), zValidator("json", turnBody), async (c) => {
    const { id } = c.req.valid("param");
    const events = eventStream();
    let started = () => {};

    const ready = new Promise<"started">((resolve) => {
      started = () => resolve("started");
    });

    const turn = takeTurn(c.var.patient.id, id, c.req.valid("json"), {
      started,
      text: (text) => events.send({ type: "text", text }),
    });

    turn.then(
      (result) => {
        if (result) events.send({ type: "final", ...result });
        events.end();
      },
      (error: Error) => {
        console.error(`streamed turn for intake ${id} failed`, error);
        events.send({ type: "error", error: error.message });
        events.end();
      },
    );

    // Not the patient's intake: a plain 404, as for the unstreamed turn.
    if ((await Promise.race([ready, turn])) === undefined) return c.json(notFound, 404);

    return c.body(events.body, 200, {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    });
  })
  // The body picture was closed without a pin: the agent asks once more, then carries on.
  .post(
    "/:id/body-skipped",
    zValidator("param", byId),
    zValidator("json", z.object({ language: languageSchema.optional() })),
    async (c) => {
      const { id } = c.req.valid("param");
      const result = await skipBodyMap(c.var.patient.id, id, c.req.valid("json").language);

      if (!result) return c.json(notFound, 404);

      return c.json(result);
    },
  )
  .post("/:id/finish", zValidator("param", byId), async (c) => {
    const { id } = c.req.valid("param");

    if (!(await finishIntake(c.var.patient.id, id))) return c.json(notFound, 404);

    return c.json({ ok: true });
  });
