import assert from "node:assert/strict";
import { test } from "node:test";
import { isPhone, normalisePhone } from "./patient.ts";

test("phone numbers are normalised to international format", () => {
  assert.equal(normalisePhone("+49 (151) 234-56.78"), "+491512345678");
  assert.equal(normalisePhone("0049 151 2345678"), "+491512345678");
});

test("only international numbers pass", () => {
  assert.ok(isPhone("+491512345678"));
  assert.ok(!isPhone("01512345678"));
  assert.ok(!isPhone("+0151234567"));
  assert.ok(!isPhone("+49"));
});
