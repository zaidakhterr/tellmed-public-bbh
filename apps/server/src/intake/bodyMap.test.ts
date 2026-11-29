import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type BodyMap,
  type BodyMapEvent,
  bodyMapEvents,
  bodyMapOf,
  nextBodyMap,
  withBodyMap,
} from "./bodyMap.ts";

/** One row per state: the state after each event, in the order of `bodyMapEvents`. */
const table: [BodyMap, BodyMap[]][] = [
  //           ask         ask_again   mark      give_up     take_back_ask take_back_again
  ["unasked", ["asked", "unasked", "marked", "unasked", "unasked", "asked"]],
  ["asked", ["asked", "reasked", "marked", "asked", "unasked", "asked"]],
  ["reasked", ["reasked", "reasked", "marked", "declined", "unasked", "asked"]],
  ["marked", ["marked", "marked", "marked", "marked", "unasked", "asked"]],
  ["declined", ["declined", "declined", "marked", "declined", "unasked", "asked"]],
];

test("every transition of the body picture", () => {
  for (const [state, row] of table) {
    assert.equal(row.length, bodyMapEvents.length);

    for (const [index, event] of bodyMapEvents.entries()) {
      assert.equal(nextBodyMap(state, event), row[index], `${state} + ${event}`);
    }
  }
});

test("the stored key is read as its state, and no key as unasked", () => {
  assert.equal(bodyMapOf({}), "unasked");
  assert.equal(bodyMapOf({ body_map: "reasked" }), "reasked");
});

test("the happy path and the two ways out", () => {
  const walk = (events: BodyMapEvent[]) =>
    events.reduce<BodyMap>((state, event) => nextBodyMap(state, event), "unasked");

  assert.equal(walk(["ask", "mark"]), "marked");
  assert.equal(walk(["ask", "ask_again", "give_up"]), "declined");
  assert.equal(walk(["ask", "ask_again", "mark"]), "marked");
  // A reply while the picture is only asked for is not a refusal.
  assert.equal(walk(["ask", "give_up"]), "asked");
});

test("unasked is the absent key, and an unchanged state keeps the same facts", () => {
  const asked = withBodyMap({ complaint: "knee pain" }, "ask");

  assert.deepEqual(asked, { complaint: "knee pain", body_map: "asked" });
  assert.equal(withBodyMap(asked, "give_up"), asked);

  const undone = withBodyMap(asked, "take_back_ask");

  assert.equal(undone.body_map, undefined);
  assert.equal(JSON.stringify(undone), JSON.stringify({ complaint: "knee pain" }));
});
