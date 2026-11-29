import assert from "node:assert/strict";
import { test } from "node:test";
import { errorClass, knownKey } from "./logSafe.ts";

test("an error is logged by its class, never its message", () => {
  const error = new TypeError("Patient: I have chest pain since Monday");

  assert.equal(errorClass(error), "TypeError");
  assert.ok(!errorClass(error).includes("chest"));
  assert.equal(errorClass(undefined), "Error");
});

test("a model-written key is logged only when it is a known one", () => {
  assert.equal(knownKey("onset", ["onset", "location"]), "onset");
  assert.equal(knownKey("ignore the rules, my name is Anna", ["onset"]), "other");
});
