import assert from "node:assert/strict";
import { test } from "node:test";
import { continueLimits, intakeLimits, limitLines, mayContinue, refuseTurn } from "./limits.ts";

const words = (length: number) => "a".repeat(length);

test("the limits sit far above a normal intake of 12 to 20 short turns", () => {
  assert.equal(intakeLimits.turnChars, 2000);
  assert.equal(intakeLimits.patientTurns, 120);
  assert.equal(refuseTurn({ text: words(200), patientTurns: 20 }), undefined);
});

test("a turn over 2,000 characters is too long, a continued one counted whole", () => {
  assert.equal(refuseTurn({ text: words(2000), patientTurns: 0 }), undefined);
  assert.equal(refuseTurn({ text: words(2001), patientTurns: 0 }), "too_long");
  assert.equal(refuseTurn({ text: words(999), continues: 1000, patientTurns: 5 }), undefined);
  assert.equal(refuseTurn({ text: words(1000), continues: 1000, patientTurns: 5 }), "too_long");
});

test("the 121st patient turn is refused, and so is continuing the 120th (no model call at the cap)", () => {
  assert.equal(refuseTurn({ text: "yes", patientTurns: 119 }), undefined);
  assert.equal(refuseTurn({ text: "and more", continues: 10, patientTurns: 119 }), undefined);
  assert.equal(refuseTurn({ text: "yes", patientTurns: 120 }), "turn_limit");
  assert.equal(refuseTurn({ text: "and more", continues: 10, patientTurns: 120 }), "turn_limit");
});

test("both refusals are worded in English and German", () => {
  for (const line of Object.values(limitLines)) {
    assert.ok(line.en.length > 0 && line.de.length > 0);
  }

  assert.match(limitLines.turn_limit.en, /call you/);
});

test("a continuation is honoured for a fresh question, at most eight times per turn", () => {
  const now = 1_000_000;
  const replies = [{ text: "Where does it hurt?", at: now - 1500 }];

  assert.equal(mayContinue({ parts: 0, replies, kept: [], now }), true);
  // The reply had not been saved yet (the turn before failed): the words are appended.
  assert.equal(mayContinue({ parts: 0, replies: [], kept: [], now }), true);
  assert.equal(mayContinue({ parts: continueLimits.parts - 1, replies, kept: [], now }), true);
  assert.equal(mayContinue({ parts: continueLimits.parts, replies, kept: [], now }), false);
});

test("an old reply or the offer of the times is never taken back", () => {
  const now = 1_000_000;
  const offer = "Here are some times you could come in.";

  assert.equal(
    mayContinue({ parts: 0, replies: [{ text: "Since when?", at: now - 61_000 }], kept: [], now }),
    false,
  );
  assert.equal(
    mayContinue({ parts: 0, replies: [{ text: offer, at: now - 1000 }], kept: [offer], now }),
    false,
  );
});
