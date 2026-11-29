import assert from "node:assert/strict";
import { test } from "node:test";
import { readFacts, readReport } from "./appointments.ts";

test("a report's missing, null or empty fields come out absent, never as 0 or 'null'", () => {
  const report = readReport({ severity: null, main_complaint: null, allergies: "" });

  assert.equal(report?.severity, undefined);
  assert.equal(report?.main_complaint, undefined);
  assert.equal(report?.allergies, undefined);
  assert.deepEqual(report?.patient_quotes, []);
});

test("a report's severity and quotes are read loosely", () => {
  assert.deepEqual(readReport({ severity: "7", character: "stechend", patient_quotes: ["Au."] }), {
    severity: 7,
    character: "stechend",
    patient_quotes: ["Au."],
  });
  assert.equal(readReport({ severity: 12 })?.severity, undefined);
  assert.equal(readReport(null), null);
});

test("facts become display strings", () => {
  assert.deepEqual(readFacts({ complaint: "Knie", severity: 6, where: ["rechts"] }), {
    complaint: "Knie",
    severity: "6",
    where: '["rechts"]',
  });
});
