import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { continuesTurn, createTurn, endsOpen, type Prediction, timing } from "./turns.ts";

type Message =
  | [number, "step", number, number, number, number]
  | [number, "text", string]
  | [number, "probe" | "flushed"];

type Session = { language: string; speech: [number, number, string][]; messages: Message[] };

const fixture: { sessions: Record<string, Session> } = JSON.parse(
  readFileSync(new URL("./turns.fixture.json", import.meta.url), "utf8"),
);

function session(name: string): Session {
  const found = fixture.sessions[name];

  assert.ok(found, `fixture ${name}`);

  return found;
}

function vad(p05: number, p1: number, p2: number, p3: number): Prediction[] {
  return [
    { horizon_s: 0.5, inactivity_prob: p05 },
    { horizon_s: 1, inactivity_prob: p1 },
    { horizon_s: 2, inactivity_prob: p2 },
    { horizon_s: 3, inactivity_prob: p3 },
  ];
}

/** Feed a recorded session to a turn; the recording's flushes answer the turn's probes. */
function replay(name: string) {
  const turn = createTurn();
  const asked: number[] = [];
  const utterances: { said: string; at: number }[] = [];
  let recordedProbes = 0;

  for (const message of session(name).messages) {
    const at = message[0];

    if (message[1] === "step") {
      const [, , p05, p1, p2, p3] = message;
      const next = turn.step(vad(p05, p1, p2, p3));

      if (next?.type === "flush") asked.push(next.id);

      if (next?.type === "end") utterances.push({ said: next.said, at });
    } else if (message[1] === "text") {
      turn.heard(message[2]);
    } else if (message[1] === "probe") {
      recordedProbes += 1;
    } else {
      const id = asked.shift();

      assert.ok(id !== undefined, `${name}: a flush came back that the turn never asked for`);

      const said = turn.flushed(id);

      if (said) utterances.push({ said, at });
    }
  }

  // The recording used the same probe rule, so the turn asks exactly when it did.
  assert.equal(asked.length, 0, `${name}: every probe was answered`);
  assert.ok(recordedProbes > 0, `${name}: the recording probed`);

  return utterances;
}

/** Seconds from the end of the spoken part to the hand-over. */
function delay(name: string, at: number, part = -1): number {
  const spoken = session(name).speech.at(part);

  assert.ok(spoken);

  return at / 1000 - spoken[1];
}

/** Today's rule before this change: end at the 2 s horizon above 0.5 once a word was heard. */
function oldRuleCutsInTheGap(name: string): boolean {
  const { speech, messages } = session(name);
  const [first, second] = speech;

  assert.ok(first && second);

  let words = 0;

  for (const message of messages) {
    if (message[1] === "text") words += 1;

    if (message[1] !== "step") continue;

    const at = message[0] / 1000;

    if (at > first[1] && at < second[0] + 0.3 && words > 0 && message[4] > 0.5) return true;
  }

  return false;
}

test("a pause before anything was said does not end a turn", () => {
  const turn = createTurn();

  for (let index = 0; index < 50; index += 1) {
    assert.equal(turn.step(vad(0.95, 0.95, 0.95, 0.95)), undefined);
  }
});

test("a short answer is handed over within 1.5 s of its last word", () => {
  for (const [name, said] of [
    ["en-short", "no, I don't"],
    ["de-short", "Nein, keine."],
  ] as const) {
    const turns = replay(name);

    assert.deepEqual(
      turns.map((each) => each.said),
      [said],
      name,
    );

    const [only] = turns;

    assert.ok(only);

    const seconds = delay(name, only.at);

    assert.ok(seconds < 1.5, `${name} took ${seconds.toFixed(2)} s`);
  }
});

test("a hesitant sentence that pauses 1.6 s after 'and' or 'also' stays one turn", () => {
  for (const [name, said] of [
    ["en-and-gap", "it hurts when I turn my head, and and when I look down,"],
    [
      "de-filler-gap",
      "Ja, wenn ich den Kopf drehe, dann also. Dann wird es ein bisschen schlimmer.",
    ],
  ] as const) {
    // The recording shows the bug: the old rule ended the turn inside the pause.
    assert.ok(oldRuleCutsInTheGap(name), `${name}: the old rule cut it`);
    assert.deepEqual(
      replay(name).map((each) => each.said),
      [said],
      name,
    );
  }
});

test("a finished sentence and a 1.5 s pause end a turn; the rest arrives as the next part", () => {
  const [first, rest] = replay("en-continued");

  assert.equal(first?.said, "it hurts when I turn my head,");
  assert.equal(rest?.said, "mostly to the left side and in the morning.");
  assert.ok(first && delay("en-continued", first.at, 0) < 1.5);

  // The screen sent the first part. The reply came back about a second later,
  // and the next word arrived well inside the window: the parts join.
  const sent = first.at;

  const firstWordOfRest = session("en-continued").messages.find(
    (message) => message[1] === "text" && message[2] === "mostly",
  );

  assert.ok(firstWordOfRest);
  assert.equal(continuesTurn({ phase: "waiting" }, firstWordOfRest[0]), true);
  assert.equal(
    continuesTurn({ phase: "shown", at: sent + 1000, action: "none" }, firstWordOfRest[0]),
    true,
  );
});

test("barge-in: words well after the reply started stop it and start a new turn", () => {
  const reply = { phase: "shown", at: 10_000, action: "none" } as const;

  assert.equal(continuesTurn(reply, 10_000 + timing.continueWithinMs + 500), false);
  assert.equal(continuesTurn({ phase: "none" }, 10_000), false);

  // A reply that changed the intake is never taken back, however soon the words come.
  for (const action of ["offer_slots", "emergency", "finish"]) {
    assert.equal(continuesTurn({ ...reply, action }, 10_100), false, action);
  }

  // The body-picture question can be: the server asks again later.
  assert.equal(continuesTurn({ ...reply, action: "body_map" }, 10_100), true);

  // At the turn level the words after a hand-over are a fresh turn.
  const turn = createTurn();

  turn.heard("my");
  turn.heard("knee.");
  assert.deepEqual(turn.step(vad(0.9, 0.9, 0.9, 0.9)), { type: "flush", id: 1 });
  assert.equal(turn.flushed(1), "my knee.");
  assert.equal(turn.heard("stop"), "stop", "the next turn starts empty");
});

test("a turn that ends on a filler waits, but never longer than the cap", () => {
  const turn = createTurn();

  turn.heard("um");
  assert.deepEqual(turn.step(vad(0.9, 0.9, 0.6, 0.5)), { type: "flush", id: 1 });
  assert.equal(turn.flushed(1), undefined, "a filler doesn't end the turn at once");

  let steps = 1;
  let said: string | undefined;

  while (!said && steps < 100) {
    const next = turn.step(vad(0.9, 0.9, 0.6, 0.5));

    steps += 1;

    if (next?.type === "end") said = next.said;
  }

  assert.equal(said, "um");
  assert.ok(
    Math.abs(steps * timing.step - timing.fillerMaxQuiet) < 0.2,
    `ended after ${steps} steps`,
  );
});

test("a wobbling VAD can't hold a filler turn past the cap", () => {
  const turn = createTurn();

  turn.heard("um");
  turn.step(vad(0.9, 0.9, 0.6, 0.5));
  turn.flushed(1);

  let steps = 0;
  let said: string | undefined;

  // Every third step dips below "quiet" without being speech.
  while (!said && steps < 100) {
    const next = turn.step(steps % 3 === 2 ? vad(0.4, 0.6, 0.5, 0.5) : vad(0.9, 0.9, 0.6, 0.5));

    steps += 1;

    if (next?.type === "end") said = next.said;
  }

  assert.equal(said, "um");
  assert.ok(steps * timing.step <= timing.fillerMaxQuiet + 0.1, `ended after ${steps} steps`);
});

test("speech while a probe is out keeps the turn open", () => {
  const turn = createTurn();

  turn.heard("it");
  turn.heard("hurts.");
  assert.deepEqual(turn.step(vad(0.9, 0.9, 0.9, 0.9)), { type: "flush", id: 1 });
  turn.step(vad(0.1, 0.1, 0.1, 0.1));
  turn.step(vad(0.1, 0.1, 0.1, 0.1));
  assert.equal(turn.flushed(1), undefined);
  assert.equal(turn.heard("badly."), "it hurts. badly.");
});

test("an unknown flush id is ignored", () => {
  const turn = createTurn();

  turn.heard("hello");
  turn.step(vad(0.9, 0.9, 0.9, 0.9));
  assert.equal(turn.flushed(999), undefined);
});

test("open endings: fillers and unfinished clauses, in both languages", () => {
  for (const words of [
    "so when I um bend down to uh pick it",
    "I tried some ice packs and",
    "it started when, um,",
    "Ja, wenn ich den Kopf drehe, also",
    "es tut weh, weil",
    "und dann",
  ]) {
    assert.equal(endsOpen(words), true, words);
  }

  for (const words of [
    "no, I don't",
    "it gets a little worse",
    "about a five, maybe six",
    "only in the afternoon",
    "I marked the spot.",
    "Nein, keine.",
    "seit drei Tagen",
    "ein bisschen schlimmer.",
  ]) {
    assert.equal(endsOpen(words), false, words);
  }
});
