/**
 * The streamed turn (`POST /api/intake/:id/turn/stream`), newline-delimited JSON:
 * `text` events carry the whole provisional line so far, then one `final` event
 * carries the same answer as the plain turn. Pure, so it is tested without a
 * browser.
 */
export type TurnEvent<Final> =
  | { type: "text"; text: string }
  | ({ type: "final" } & Final)
  | { type: "error"; error: string };

/** With no event for this long the stream counts as broken (a server that died mid-turn). */
export const quietLimitMs = 30_000;

function quiet(ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const done = new Promise<"quiet">((resolve) => {
    timer = setTimeout(() => resolve("quiet"), ms);
  });

  return { done, stop: () => clearTimeout(timer) };
}

/**
 * Reads the stream to its final event: `onText` gets each provisional line, the
 * promise the final answer. Rejects when the stream breaks, goes quiet, ends
 * without a final event, or reports an error; the turn was saved on the server
 * all the same, so the caller reloads the intake rather than sending it again.
 */
export async function readTurn<Final>(
  body: ReadableStream<Uint8Array>,
  onText: (text: string) => void,
  quietMs = quietLimitMs,
): Promise<Final> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    for (;;) {
      const wait = quiet(quietMs);
      const next = await Promise.race([reader.read(), wait.done]);

      wait.stop();

      if (next === "quiet") throw new Error("the turn's stream went quiet");

      if (next.done) throw new Error("the turn's stream ended without its answer");
      buffer += decoder.decode(next.value, { stream: true });

      const lines = buffer.split("\n");

      buffer = lines.pop() ?? "";

      for (const line of lines) {
        if (!line.trim()) continue;

        const event: TurnEvent<Final> = JSON.parse(line);

        if (event.type === "text") onText(event.text);

        if (event.type === "error") throw new Error(event.error);

        // The final event is the answer itself, with its `type` beside it.
        if (event.type === "final") return event;
      }
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}
