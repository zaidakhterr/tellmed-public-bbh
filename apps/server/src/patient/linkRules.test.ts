import assert from "node:assert/strict";
import { test } from "node:test";
import { phoneEnd, signInPath } from "./linkRules.ts";

test("a GET of the link goes to the sign-in page with the token in the fragment", () => {
  assert.equal(signInPath("demo", "abc_-123"), "/c/demo/sign-in#abc_-123");
  assert.equal(signInPath("a b", "x"), "/c/a%20b/sign-in#x");
});

test("the sign-in page shows only the phone's last two digits", () => {
  assert.equal(phoneEnd("+4915512345642"), "42");
  assert.equal(phoneEnd("+49 155 1234 5607"), "07");
});
