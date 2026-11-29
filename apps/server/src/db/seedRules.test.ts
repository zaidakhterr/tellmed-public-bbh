import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clinicOnReseed,
  clinicSeed,
  earlierClinicSeed,
  earlierReceptionName,
  receptionName,
  reseeded,
} from "./seedRules.ts";

test("upgrading the earlier seed moves the German clinic to the English one", () => {
  assert.deepEqual(clinicOnReseed(earlierClinicSeed, true), {
    name: "Lindenpark Clinic",
    language: "en",
  });
});

test("a fresh seed's clinic stays as it is", () => {
  assert.deepEqual(clinicOnReseed(clinicSeed, false), clinicSeed);
  assert.deepEqual(clinicOnReseed(clinicSeed, true), clinicSeed);
});

test("upgrading: a name an admin set stays, the language still moves", () => {
  assert.deepEqual(clinicOnReseed({ name: "Praxis Dr. Example", language: "de" }, true), {
    name: "Praxis Dr. Example",
    language: "en",
  });
});

test("upgrading: a language an admin set stays, the name still moves", () => {
  assert.deepEqual(clinicOnReseed({ name: "Praxis am Lindenpark", language: "en" }, true), {
    name: "Lindenpark Clinic",
    language: "en",
  });
});

test("after the upgrade, German chosen by an admin survives a re-run", () => {
  assert.deepEqual(clinicOnReseed({ name: "Lindenpark Clinic", language: "de" }, false), {
    name: "Lindenpark Clinic",
    language: "de",
  });
});

test("only the exact earlier value moves", () => {
  assert.equal(
    clinicOnReseed({ name: "Praxis am Lindenpark ", language: "de" }, true).name,
    "Praxis am Lindenpark ",
  );
  assert.equal(reseeded(earlierReceptionName, earlierReceptionName, receptionName), receptionName);
  assert.equal(reseeded("Front desk", earlierReceptionName, receptionName), "Front desk");
  assert.equal(reseeded(receptionName, earlierReceptionName, receptionName), receptionName);
});
