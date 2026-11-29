import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clinicOnReseed,
  clinicSeed,
  demoPassword,
  earlierClinicSeed,
  earlierReceptionName,
  printsLinks,
  receptionName,
  reseeded,
  seedPassword,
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

test("production gets no known demo password; development and a set one do", () => {
  assert.deepEqual(seedPassword(undefined, undefined), { ok: true, password: demoPassword });
  assert.deepEqual(seedPassword("", "development"), { ok: true, password: demoPassword });
  assert.deepEqual(seedPassword("a-long-one", "production"), { ok: true, password: "a-long-one" });
  assert.equal(seedPassword(undefined, "production").ok, false);
  assert.equal(seedPassword("", "production").ok, false);
});

test("sign-in links are printed only when asked for, and never in production", () => {
  assert.equal(printsLinks(true, undefined), true);
  assert.equal(printsLinks(false, undefined), false);
  assert.equal(printsLinks(true, "production"), false);
});
