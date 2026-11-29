import assert from "node:assert/strict";
import { test } from "node:test";
import { barAt, barCount, bars, type Sample } from "./bars.ts";

function said(who: Sample["who"], levels: number[]): Sample[] {
  return levels.map((level) => ({ level, who }));
}

test("an odd number of bars fills the width", () => {
  assert.equal(barCount(0), 1);
  assert.equal(barCount(6), 1);
  assert.equal(barCount(290), 23);
  assert.equal(barCount(300), 25);

  for (const width of [120, 290, 331, 640]) {
    const count = barCount(width);

    assert.equal(count % 2, 1);
    assert.ok(count * bars.width + (count - 1) * bars.gap <= width);
  }
});

test("silence leaves a flat row of dots, in every listening state", () => {
  const quiet = said(
    "patient",
    Array.from({ length: 23 }, () => 0),
  );

  for (let index = 0; index < 23; index += 1) {
    assert.equal(barAt("listening", index, 23, 3, quiet).rise, 0);
    assert.equal(barAt("listening", index, 23, 3, quiet).alpha, bars.dim);
    assert.equal(barAt("waiting", index, 23, 3, quiet).rise, 0);
    assert.equal(barAt("listening", index, 23, 3, []).rise, 0);
    assert.deepEqual(barAt("still", index, 23, 3, quiet), { rise: 0, alpha: bars.dim });
  }
});

test("the newest level stands on the right and moves left as it ages", () => {
  const started = said("patient", [0.5, 0, 0]);

  assert.ok(barAt("listening", 22, 23, 0, started).rise > 0.6);
  assert.equal(barAt("listening", 21, 23, 0, started).rise, 0);
  assert.equal(barAt("listening", 0, 23, 0, started).rise, 0);

  // Two steps on, the same level is two bars further left.
  const later = said("patient", [0, 0, 0.5, 0, 0]);

  assert.equal(barAt("listening", 22, 23, 0, later).rise, 0);
  assert.ok(barAt("listening", 20, 23, 0, later).rise > 0.6);
});

test("the patient's voice is drawn strong and the agent's speech faint", () => {
  const patient = barAt("listening", 22, 23, 0, said("patient", [0.5]));
  const agent = barAt("speaking", 22, 23, 0, said("agent", [0.8]));

  assert.equal(patient.alpha, 1);
  assert.equal(agent.alpha, bars.strength.agent);
  assert.ok(agent.rise > 0.5);

  // A patient's bar keeps its strength while it moves out under the agent's speech.
  const mixed: Sample[] = [...said("agent", [0.8, 0.8]), ...said("patient", [0.5])];

  assert.equal(barAt("speaking", 20, 23, 0, mixed).alpha, 1);
  assert.equal(barAt("speaking", 21, 23, 0, mixed).alpha, bars.strength.agent);
});

test("every bar stays between a dot and the full height", () => {
  const loud = said(
    "patient",
    Array.from({ length: 60 }, () => 1),
  );

  for (const mode of ["still", "waiting", "listening", "thinking", "speaking"] as const) {
    for (const seconds of [0, 0.37, 1.9, 12.4]) {
      for (let index = 0; index < 51; index += 1) {
        const bar = barAt(mode, index, 51, seconds, loud);

        assert.ok(bar.rise >= 0 && bar.rise <= 1, `${mode} rise ${bar.rise}`);
        assert.ok(bar.alpha > 0 && bar.alpha <= 1, `${mode} alpha ${bar.alpha}`);
      }
    }
  }
});
