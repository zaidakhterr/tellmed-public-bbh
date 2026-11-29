import assert from "node:assert/strict";
import { test } from "node:test";
import { activityTiming, createActivity, glowLevel } from "./activity.ts";
import type { GateMode, GateReading } from "./gate.ts";

/** One reading every 80 ms, like the gate's frames. */
const step = 80;

function reading(mode: GateMode, voice: boolean): GateReading {
  return {
    open: voice || mode !== "gating",
    mode,
    level: voice ? -25 : -60,
    room: -60,
    speaker: -25,
    threshold: -39,
  };
}

/** Feeds `count` readings from `start` ms; returns the changes with their times. */
function feed(
  activity: ReturnType<typeof createActivity>,
  start: number,
  count: number,
  mode: GateMode,
  voice: boolean,
) {
  const changes: { at: number; voiced: boolean; loud: boolean }[] = [];

  for (let index = 0; index < count; index += 1) {
    const at = start + index * step;
    const change = activity.next(reading(mode, voice), at);

    if (change) changes.push({ at, ...change });
  }

  return changes;
}

test("a voice turns voiced on at once and off after the hold", () => {
  const activity = createActivity();

  assert.deepEqual(feed(activity, 0, 5, "gating", true), [{ at: 0, voiced: true, loud: false }]);

  const after = feed(activity, 400, 20, "gating", false);

  assert.equal(after.length, 1);
  assert.equal(after[0]?.voiced, false);
  assert.ok((after[0]?.at ?? 0) - 320 > activityTiming.voicedHold);
});

test("short gaps between syllables keep voiced on, without a change per frame", () => {
  const activity = createActivity();
  let changes = 0;

  for (let syllable = 0; syllable < 10; syllable += 1) {
    const start = syllable * 480;

    changes += feed(activity, start, 4, "gating", true).length;
    changes += feed(activity, start + 320, 2, "gating", false).length;
  }

  assert.equal(changes, 1);
});

test("a loud room is reported only after it lasts, and cleared only after quiet lasts", () => {
  const activity = createActivity();
  const short = feed(activity, 0, 10, "loud", false);

  assert.deepEqual(short, []);

  const quietAgain = feed(activity, 800, 5, "gating", false);

  assert.deepEqual(quietAgain, []);

  const long = feed(activity, 2000, 30, "loud", false);

  assert.equal(long.length, 1);
  assert.equal(long[0]?.loud, true);
  assert.ok((long[0]?.at ?? 0) - 2000 >= activityTiming.loudAfter);

  // One quiet moment inside the loud room changes nothing.
  assert.deepEqual(feed(activity, 4400, 3, "gating", false), []);
  assert.deepEqual(feed(activity, 4640, 5, "loud", false), []);

  const cleared = feed(activity, 5040, 60, "gating", false);

  assert.equal(cleared.length, 1);
  assert.equal(cleared[0]?.loud, false);
  assert.ok((cleared[0]?.at ?? 0) - 5040 >= activityTiming.quietAfter);
});

test("learning and off never count as a loud room", () => {
  const activity = createActivity();

  assert.deepEqual(feed(activity, 0, 60, "learning", false), []);
  assert.deepEqual(feed(activity, 4800, 60, "off", false), []);
});

test("reset clears both, once", () => {
  const activity = createActivity();

  feed(activity, 0, 40, "loud", true);
  assert.deepEqual(activity.reset(), { voiced: false, loud: false });
  assert.equal(activity.reset(), undefined);
});

test("the glow level is 0 for a closed gate and rises with the voice", () => {
  const silent = new Float32Array(1920);
  const quietVoice = new Float32Array(1920).map((_, i) => 0.01 * Math.sin(i / 3));
  const loudVoice = new Float32Array(1920).map((_, i) => 0.2 * Math.sin(i / 3));

  assert.equal(glowLevel(silent), 0);
  assert.ok(glowLevel(quietVoice) > 0.1 && glowLevel(quietVoice) < 0.5);
  assert.ok(glowLevel(loudVoice) > 0.8);
});
