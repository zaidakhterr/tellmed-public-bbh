import assert from "node:assert/strict";
import { test } from "node:test";
import { nothingOnFile, type OnFile } from "./basics.ts";
import { withBodyMap } from "./bodyMap.ts";
import type { Facts } from "./facts.ts";
import { dueStep, earlyLine, type FlowState, lines, questionOrder, type Step } from "./flow.ts";

const allOnFile: OnFile = { name: true, date_of_birth: true, height_weight: true };
const medical: Facts = { complaint: "knee pain", asked: [...questionOrder] };

/** Facts, patient turns so far, what is on file, and the step that is due. */
const table: [string, Facts, number, OnFile, Step][] = [
  [
    "the first turn asks the first open question, and the model may ask for the picture",
    {},
    1,
    allOnFile,
    { kind: "question", key: "complaint", followUp: false, bodyMapOpen: true },
  ],
  [
    "the second turn asks for the picture",
    { complaint: "knee pain" },
    2,
    allOnFile,
    { kind: "body_map" },
  ],
  [
    "a medical question after the complaint leaves room for one follow-up",
    { complaint: "knee pain", body_map: "asked" },
    3,
    allOnFile,
    { kind: "question", key: "location", followUp: true, bodyMapOpen: false },
  ],
  [
    "a mark answers where",
    { complaint: "knee pain", body_map: "marked" },
    3,
    allOnFile,
    { kind: "question", key: "onset", followUp: true, bodyMapOpen: false },
  ],
  [
    "a follow-up is asked once",
    { complaint: "knee pain", body_map: "marked", asked: ["follow_up"] },
    3,
    allOnFile,
    { kind: "question", key: "onset", followUp: false, bodyMapOpen: false },
  ],
  [
    "the first basics question takes the bridge",
    { ...medical, body_map: "marked" },
    10,
    nothingOnFile,
    { kind: "first_basic", key: "name", bodyMapOpen: false },
  ],
  [
    "the next basics question is an ordinary one with no follow-up",
    { ...medical, body_map: "marked", asked: [...questionOrder, "name"] },
    11,
    nothingOnFile,
    { kind: "question", key: "date_of_birth", followUp: false, bodyMapOpen: false },
  ],
  [
    "a basic on file is skipped",
    { ...medical, body_map: "marked" },
    10,
    { ...allOnFile, height_weight: false },
    { kind: "first_basic", key: "height_weight", bodyMapOpen: false },
  ],
  [
    "every question done with the picture never asked: ask for it",
    medical,
    1,
    allOnFile,
    { kind: "body_map" },
  ],
  [
    "every question done but no mark: once more",
    { ...medical, body_map: "asked" },
    10,
    allOnFile,
    { kind: "body_map_again" },
  ],
  ["marked: the times", { ...medical, body_map: "marked" }, 10, allOnFile, { kind: "offer" }],
  ["declined: the times", { ...medical, body_map: "declined" }, 10, allOnFile, { kind: "offer" }],
];

function state(facts: Facts, patientTurns: number, onFile: OnFile): FlowState {
  return { language: "en", facts, patientTurns, specialties: ["general"], onFile };
}

test("what is due, from the facts alone", () => {
  for (const [name, facts, turns, onFile, step] of table) {
    assert.deepEqual(dueStep(facts, state(facts, turns, onFile)), step, name);
  }
});

test("a reply to the second chance counts as declined before the step is read", () => {
  const facts: Facts = { ...medical, body_map: "reasked" };
  const replied = withBodyMap(facts, "give_up");

  assert.deepEqual(dueStep(replied, state(replied, 11, allOnFile)), { kind: "offer" });
  assert.deepEqual(earlyLine(state(facts, 11, allOnFile)), { line: lines.offer.en });
});
