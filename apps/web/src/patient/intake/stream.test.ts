import assert from "node:assert/strict";
import { test } from "node:test";
import { readTurn } from "./stream.ts";

type Final = { say: string; action: string };

/** A response body that delivers `chunks` as they are, one per read. */
function body(chunks: readonly string[], end = true): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let index = 0;

  return new ReadableStream({
    pull(controller) {
      const chunk = chunks[index];

      index += 1;

      if (chunk !== undefined) controller.enqueue(encoder.encode(chunk));
      else if (end) controller.close();
    },
  });
}

test("text events reach the bubble in order, then the final answer resolves", async () => {
  const seen: string[] = [];

  const final = await readTurn<Final>(
    body([
      '{"type":"text","text":"Two days,"}\n{"type":"te',
      'xt","text":"Two days, okay. What does it feel like?"}\n',
      '{"type":"final","say":"Two days, okay. What does it feel like?","action":"none"}\n',
    ]),
    (text) => seen.push(text),
  );

  assert.deepEqual(seen, ["Two days,", "Two days, okay. What does it feel like?"]);
  assert.equal(final.say, "Two days, okay. What does it feel like?");
  assert.equal(final.action, "none");
});

test("the final event wins over whatever was streamed", async () => {
  const final = await readTurn<Final>(
    body([
      '{"type":"text","text":"Since when?"}\n',
      '{"type":"final","say":"This could be an emergency. Please call 112 now.","action":"emergency"}\n',
    ]),
    () => {},
  );

  assert.equal(final.action, "emergency");
});

test("a stream that ends early, reports an error or goes quiet rejects", async () => {
  await assert.rejects(readTurn<Final>(body(['{"type":"text","text":"Since"}\n']), () => {}));
  await assert.rejects(
    readTurn<Final>(body(['{"type":"error","error":"model down"}\n']), () => {}),
    /model down/,
  );
  await assert.rejects(
    readTurn<Final>(body([], false), () => {}, 30),
    /quiet/,
  );
});
