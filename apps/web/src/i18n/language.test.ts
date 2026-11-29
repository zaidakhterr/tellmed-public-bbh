import assert from "node:assert/strict";
import { test } from "node:test";
import { defineStrings, pickLanguage, stringsFor } from "./language.ts";

test("a language picked in this browser wins over the browser's own", () => {
  assert.equal(pickLanguage("en", ["de-DE"]), "en");
  assert.equal(pickLanguage("de", ["en-US"]), "de");
});

test("without a choice, the first supported browser language is used", () => {
  assert.equal(pickLanguage(null, ["de-AT", "en"]), "de");
  assert.equal(pickLanguage(null, ["fr-FR", "en-GB"]), "en");
  assert.equal(pickLanguage("xx", ["DE"]), "de");
});

test("anything else falls back to English", () => {
  assert.equal(pickLanguage(null, []), "en");
  assert.equal(pickLanguage(null, ["fr", "tr"]), "en");
});

test("strings come back in the asked language", () => {
  const strings = defineStrings({ en: { hello: "Hello" }, de: { hello: "Hallo" } });

  assert.equal(stringsFor(strings, "en").hello, "Hello");
  assert.equal(stringsFor(strings, "de").hello, "Hallo");
});

// Typecheck only: a key missing in one language, or extra in one, is an error.
// @ts-expect-error German lacks "bye".
defineStrings({ en: { hello: "Hello", bye: "Bye" }, de: { hello: "Hallo" } });

// @ts-expect-error German has a key English does not.
defineStrings({ en: { hello: "Hello" }, de: { hello: "Hallo", bye: "Tschüss" } });
