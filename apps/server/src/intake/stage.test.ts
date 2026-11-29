import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isOpen,
  nextStage,
  type Stage,
  type StageEvent,
  stageEvents,
  stageOf,
  stages,
  standingAction,
} from "./stage.ts";

const key = "5b1f0c9e-0000-4000-8000-000000000001";

test("the stage is read from the status and the specialty", () => {
  assert.equal(stageOf({ status: "open", specialtyId: null }), "asking");
  assert.equal(stageOf({ status: "open", specialtyId: key }), "offered");
  assert.equal(stageOf({ status: "completed", specialtyId: key }), "completed");
  assert.equal(stageOf({ status: "completed", specialtyId: null }), "completed");
  assert.equal(stageOf({ status: "emergency", specialtyId: key }), "emergency");
});

test("every transition of an intake's life", () => {
  const table: [Stage, StageEvent, Stage | undefined][] = [
    ["asking", "offer", "offered"],
    ["asking", "close", "completed"],
    ["asking", "emergency", "emergency"],
    ["offered", "offer", undefined],
    ["offered", "close", "completed"],
    ["offered", "emergency", "emergency"],
    ["completed", "offer", undefined],
    ["completed", "close", "completed"],
    ["completed", "emergency", undefined],
    ["emergency", "offer", undefined],
    ["emergency", "close", undefined],
    ["emergency", "emergency", "emergency"],
  ];

  assert.equal(table.length, stages.length * stageEvents.length);

  for (const [stage, event, next] of table) {
    assert.equal(nextStage(stage, event), next, `${stage} + ${event}`);
  }
});

test("only an open intake takes turns, and each stage has its standing action", () => {
  assert.deepEqual(stages.filter(isOpen), ["asking", "offered"]);
  assert.deepEqual(
    stages.map((stage) => standingAction[stage]),
    ["none", "offer_slots", "finish", "emergency"],
  );
});
