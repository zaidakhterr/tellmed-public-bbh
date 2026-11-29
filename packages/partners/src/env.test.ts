import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { env, isConfigured, PartnerNotConfigured } from "./env.ts";

// Whatever .env holds, these tests set and restore the variables they read.
const saved = { key: process.env.ESPRESSO_API_KEY, url: process.env.ESPRESSO_BASE_URL };

afterEach(() => {
  for (const [name, value] of [
    ["ESPRESSO_API_KEY", saved.key],
    ["ESPRESSO_BASE_URL", saved.url],
  ] as const) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

test("a partner without its key is not configured, and its reader names the missing key", () => {
  delete process.env.ESPRESSO_API_KEY;

  assert.equal(isConfigured("espresso"), false);
  assert.throws(
    () => env.espresso(),
    (error) => error instanceof PartnerNotConfigured && error.missing.includes("ESPRESSO_API_KEY"),
  );
});

test("an empty value counts as unset, so its default applies", () => {
  process.env.ESPRESSO_API_KEY = "test-key";
  process.env.ESPRESSO_BASE_URL = "";

  assert.equal(isConfigured("espresso"), true);
  assert.match(env.espresso().ESPRESSO_BASE_URL, /^https:\/\//);
});
