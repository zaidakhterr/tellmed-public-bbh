import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkAge,
  checkBasics,
  checkDate,
  checkHeight,
  checkName,
  checkWeight,
  mergeBasics,
  onFile,
} from "./basics.ts";

const today = "2026-11-28";

test("a date of birth must be a real date between 1900 and today", () => {
  assert.equal(checkDate("1990-03-12", today), "1990-03-12");
  assert.equal(checkDate("1900-01-01", today), "1900-01-01");
  assert.equal(checkDate("2026-11-28", today), "2026-11-28");
  assert.equal(checkDate("2026-11-29", today), undefined, "tomorrow");
  assert.equal(checkDate("1899-12-31", today), undefined);
  assert.equal(checkDate("1990-02-31", today), undefined, "no 31 February");
  assert.equal(checkDate("12.03.1990", today), undefined, "only YYYY-MM-DD");
  assert.equal(checkDate("", today), undefined);
});

test("height 40 to 250 cm, weight 2 to 400 kg; anything else is dropped", () => {
  assert.equal(checkHeight("180"), 180);
  assert.equal(checkHeight("177.8"), 178);
  assert.equal(checkHeight("1.80"), undefined, "metres are the model's job to convert");
  assert.equal(checkHeight("300"), undefined);
  assert.equal(checkHeight("tall"), undefined);
  assert.equal(checkWeight("78"), 78);
  assert.equal(checkWeight("77,5"), 77.5);
  assert.equal(checkWeight("1"), undefined);
  assert.equal(checkWeight("401"), undefined);
  assert.equal(checkWeight("-5"), undefined);
});

test("a name is letters and the usual marks; an age is whole years", () => {
  assert.equal(checkName("  Anna   Weber "), "Anna Weber");
  assert.equal(checkName("Jörg O'Neill-Schäfer"), "Jörg O'Neill-Schäfer");
  assert.equal(checkName("A"), undefined);
  assert.equal(checkName("R2D2"), undefined);
  assert.equal(checkName(""), undefined);
  assert.equal(checkName("none"), undefined, "a placeholder is no name");
  assert.equal(checkName("No."), undefined);
  assert.equal(checkName("Unbekannt"), undefined);
  assert.equal(checkName("Noah"), "Noah");
  assert.equal(checkAge("34"), "34");
  assert.equal(checkAge("34.5"), undefined);
  assert.equal(checkAge("200"), undefined);
});

test("a stated age is kept as an age, never turned into a date of birth", () => {
  const answer = { name: "", date_of_birth: "", age: "34", height_cm: "", weight_kg: "" };
  const { basics, age } = checkBasics(answer, today);

  assert.equal(basics.dateOfBirth, undefined);
  assert.equal(age, "34");

  const withDate = checkBasics({ ...answer, date_of_birth: "1992-05-05" }, today);

  assert.equal(withDate.basics.dateOfBirth, "1992-05-05");
  assert.equal(withDate.age, undefined);
});

test("new valid values win; what the row has stays; height and weight count together", () => {
  const row = { name: "Anna Weber", heightCm: 170 };
  const merged = mergeBasics(row, { weightKg: 65 });

  assert.deepEqual(merged, {
    name: "Anna Weber",
    dateOfBirth: undefined,
    heightCm: 170,
    weightKg: 65,
  });
  assert.deepEqual(onFile(row), { name: true, date_of_birth: false, height_weight: false });
  assert.deepEqual(onFile(merged), { name: true, date_of_birth: false, height_weight: true });
});
