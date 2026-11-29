import assert from "node:assert/strict";
import { test } from "node:test";
import { busy, maxWaiting, oneAtATime } from "./inflight.ts";

/** A turn that runs until `release` is called. */
function held() {
  let release = () => {};

  const done = new Promise<string>((resolve) => {
    release = () => resolve("1");
  });

  return { release: () => release(), work: () => done };
}

test("turns of one intake run one after another", async () => {
  const order: string[] = [];
  const turn = held();
  const first = oneAtATime("a", turn.work);

  const second = oneAtATime("a", async () => {
    order.push("second");

    return "2";
  });

  await new Promise((resolve) => setTimeout(resolve, 10));
  order.push("released");
  turn.release();

  assert.equal(await first, "1");
  assert.equal(await second, "2");
  assert.deepEqual(order, ["released", "second"]);
});

test("past maxWaiting, the next request is refused at once and the queue stops growing", async () => {
  const turn = held();
  const first = oneAtATime("b", turn.work);

  const queued = Array.from({ length: maxWaiting }, (_, index) =>
    oneAtATime("b", async () => `queued ${index}`),
  );

  assert.equal(await oneAtATime("b", async () => "one too many"), busy);

  turn.release();
  assert.equal(await first, "1");
  assert.deepEqual(
    await Promise.all(queued),
    queued.map((_, index) => `queued ${index}`),
  );

  // Once the queue drained, the intake takes turns again.
  assert.equal(await oneAtATime("b", async () => "later"), "later");
});

test("a turn still running past the wait limit refuses the one behind it", async () => {
  const turn = held();
  const first = oneAtATime("c", turn.work);

  assert.equal(await oneAtATime("c", async () => "late", 20), busy);
  turn.release();
  assert.equal(await first, "1");
});
