import assert from "node:assert/strict";
import { test } from "node:test";
import { nothingOnFile, type OnFile } from "./basics.ts";
import type { Facts } from "./facts.ts";
import {
  type Early,
  earlyLine,
  type FlowState,
  lines,
  type ModelTurn,
  type PartialTurn,
  provisionalLine,
  questionOrder,
  questions,
  settle,
} from "./flow.ts";
import { busy, isBusy, oneAtATime, settled } from "./inflight.ts";

const specialties = ["general", "orthopaedics"];
const allOnFile: OnFile = { name: true, date_of_birth: true, height_weight: true };

function state(facts: Facts, patientTurns: number, onFile = allOnFile): FlowState {
  return { language: "en", facts, patientTurns, specialties, onFile };
}

function model(asking: string, say: string, action: ModelTurn["action"] = "none"): ModelTurn {
  return { say, asking, action, specialty: "general" };
}

function expecting(early: Early): Extract<Early, { expect: string }> {
  if (!("expect" in early)) throw new Error(`expected a prediction, got the line "${early.line}"`);

  return early;
}

const done: PartialTurn = { action: "none", asking: "", say: "", sayDone: true };

/** Facts along one conversation, each with the patient turns so far. */
const along: [Facts, number, OnFile][] = [
  [{}, 1, nothingOnFile],
  [{ complaint: "knee pain" }, 1, nothingOnFile],
  [{ complaint: "knee pain", body_map: "marked" }, 2, nothingOnFile],
  [{ complaint: "knee pain", body_map: "asked", asked: ["onset"] }, 4, nothingOnFile],
  [{ complaint: "knee pain", body_map: "marked", asked: [...questionOrder] }, 10, nothingOnFile],
  [
    { complaint: "knee pain", body_map: "marked", asked: [...questionOrder, "name"] },
    11,
    nothingOnFile,
  ],
  [{ complaint: "knee pain", body_map: "asked", asked: [...questionOrder] }, 10, allOnFile],
  [{ complaint: "knee pain", body_map: "reasked", asked: [...questionOrder] }, 11, allOnFile],
  [{ complaint: "knee pain", body_map: "declined", asked: [...questionOrder] }, 11, allOnFile],
];

test("a fixed line sent early is exactly what any model answer settles to", () => {
  for (const [facts, turns, onFile] of along) {
    const early = earlyLine(state(facts, turns, onFile));

    if (!("line" in early)) continue;

    for (const answer of [
      model("none", "Anything?"),
      model("medications", "Any medicines?"),
      model("follow_up", "Does it spread?"),
      model("none", "Show me?", "body_map"),
    ]) {
      assert.equal(settle(answer, state(facts, turns, onFile)).say, early.line);
    }
  }
});

test("a model line that asks the expected question is shown as it will be saved", () => {
  for (const [facts, turns, onFile] of along) {
    const early = earlyLine(state(facts, turns, onFile));

    if (!("expect" in early)) continue;

    const say = "Two days, okay. What does it feel like?";
    const partial: PartialTurn = { ...done, asking: early.expect, say };

    assert.equal(provisionalLine(partial, early, "en"), say);
    assert.equal(settle(model(early.expect, say), state(facts, turns, onFile)).say, say);
  }
});

test("the body picture is sent at once from the second turn, and when no question is left", () => {
  assert.deepEqual(earlyLine(state({ complaint: "knee" }, 2)), { line: lines.bodyMap.en });

  const all: Facts = { asked: [...questionOrder] };

  assert.deepEqual(earlyLine(state(all, 1)), { line: lines.bodyMap.en });
  assert.deepEqual(earlyLine(state({ ...all, body_map: "asked" }, 9)), {
    line: lines.bodyMapAgain.en,
  });
  assert.deepEqual(earlyLine(state({ ...all, body_map: "reasked" }, 9)), { line: lines.offer.en });
  assert.deepEqual(earlyLine(state({ ...all, body_map: "marked" }, 9)), { line: lines.offer.en });
});

test("the first basics question is sent at once with its bridge, the next ones are not", () => {
  const medical: Facts = { complaint: "knee pain", body_map: "marked", asked: [...questionOrder] };

  assert.deepEqual(earlyLine(state(medical, 10, nothingOnFile)), {
    line: `${lines.basicsBridge.en} ${questions.name.en}`,
  });

  const later = earlyLine(
    state({ ...medical, asked: [...questionOrder, "name"] }, 11, nothingOnFile),
  );

  assert.equal(expecting(later).expect, "date_of_birth");
  assert.equal(expecting(later).followUp, false);
});

test("on the first turn the model's action is read first: body_map gives the fixed line", () => {
  const early = expecting(earlyLine(state({}, 1)));

  assert.equal(early.bodyMapOpen, true);
  assert.equal(
    provisionalLine({ asking: "location", say: "Where?", sayDone: false }, early, "en"),
    undefined,
  );
  assert.equal(
    provisionalLine({ action: "body_map", sayDone: false }, early, "en"),
    lines.bodyMap.en,
  );
  assert.equal(
    provisionalLine(
      { action: "none", asking: "complaint", say: "What's wrong?", sayDone: false },
      early,
      "en",
    ),
    "What's wrong?",
  );
});

test("nothing is shown while `asking` is unfinished or names another question", () => {
  const early = expecting(earlyLine(state({ complaint: "knee", body_map: "marked" }, 3)));

  assert.equal(early.expect, "onset");
  assert.equal(
    provisionalLine({ action: "none", say: "Since", sayDone: false }, early, "en"),
    undefined,
  );
  assert.equal(
    provisionalLine(
      { action: "none", asking: "character", say: "How does it feel?", sayDone: false },
      early,
      "en",
    ),
    undefined,
  );
  assert.equal(
    provisionalLine(
      { action: "none", asking: "onset", say: "Since when?", sayDone: false },
      early,
      "en",
    ),
    "Since when?",
  );
});

test("a follow-up is shown only while one may still be kept", () => {
  const facts: Facts = { complaint: "tingling", location: "arm", body_map: "marked" };
  const open = expecting(earlyLine(state(facts, 3)));
  const say = "Does it spread into your hand?";
  const partial: PartialTurn = { action: "none", asking: "follow_up", say, sayDone: true };

  assert.equal(provisionalLine(partial, open, "en"), say);
  assert.equal(settle(model("follow_up", say), state(facts, 3)).say, say);

  const used = expecting(earlyLine(state({ ...facts, asked: ["follow_up"] }, 4)));

  assert.equal(provisionalLine(partial, used, "en"), undefined);
});

test("a line that may open with thanks is held back whole, then shown without the opener", () => {
  const early = expecting(earlyLine(state({ complaint: "knee", body_map: "marked" }, 3)));
  const base = { action: "none", asking: "onset" };

  for (const start of ["", "T", "Thank", "Thank you", "Thanks, Kim.", "Vielen", "Danke. Seit"]) {
    assert.equal(
      provisionalLine({ ...base, say: start, sayDone: false }, early, "en"),
      undefined,
      start,
    );
  }

  const full = "Thank you, Kim. Since when have you had it?";

  assert.equal(
    provisionalLine({ ...base, say: full, sayDone: true }, early, "en"),
    "Since when have you had it?",
  );
  assert.equal(
    settle(model("onset", full), state({ complaint: "knee", body_map: "marked" }, 3)).say,
    "Since when have you had it?",
  );
  assert.equal(provisionalLine({ ...base, say: "That's", sayDone: false }, early, "en"), "That's");
});

test("one turn at a time per intake: the next one waits, and a reload waits for every turn queued", async () => {
  const order: string[] = [];
  let finish = () => {};

  const first = oneAtATime("a", async () => {
    order.push("first starts");
    await new Promise<void>((resolve) => {
      finish = resolve;
    });
    order.push("first saved");
  });

  const second = oneAtATime("a", async () => {
    order.push("second starts");
  });

  const other = oneAtATime("b", async () => {
    order.push("other intake");
  });

  const reload = settled("a").then(() => order.push("reload"));

  await other;
  finish();
  await Promise.all([first, second, reload]);

  assert.deepEqual(order, [
    "first starts",
    "other intake",
    "first saved",
    "second starts",
    "reload",
  ]);
});

test("a failed turn frees the intake; behind a hung one the next is refused, never run alongside", async () => {
  await assert.rejects(oneAtATime("c", () => Promise.reject(new Error("model down"))));
  assert.equal(await oneAtATime("c", async () => "next"), "next");

  let ran = false;
  let release = () => {};

  const hung = oneAtATime(
    "d",
    () =>
      new Promise<string>((resolve) => {
        release = () => resolve("hung one done");
      }),
    50,
  );

  const second = await oneAtATime(
    "d",
    async () => {
      ran = true;

      return "ran alongside";
    },
    50,
  );

  assert.equal(second, busy);
  assert.ok(isBusy(second));
  assert.equal(ran, false);

  // The refused one does not free the intake: a third still waits for the hung one.
  const third = oneAtATime("d", async () => "after the hung one", 1000);

  release();
  assert.equal(await hung, "hung one done");
  assert.equal(await third, "after the hung one");
});
