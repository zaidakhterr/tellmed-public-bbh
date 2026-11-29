import assert from "node:assert/strict";
import { test } from "node:test";
import {
  block,
  createGate,
  createGatedStream,
  type GateReading,
  gateOnAt,
  gateTiming,
} from "./gate.ts";

/** 20 ms blocks per second. */
const second = 50;

/** A seeded random number in [0, 1), so every run sees the same sequences. */
function random(seed: number) {
  let state = seed;

  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;

    return state / 2_147_483_648;
  };
}

/**
 * Speech levels: syllables (160 to 240 ms) near `peak`, with dips 15 to 25 dB
 * lower between them and a short gap at `floor` after every few words.
 */
function speech(peak: number, floor: number, seconds: number, seed: number): number[] {
  const next = random(seed);
  const out: number[] = [];

  while (out.length < seconds * second) {
    const syllables = 2 + Math.floor(next() * 4);

    for (let s = 0; s < syllables; s += 1) {
      const length = 8 + Math.floor(next() * 5);

      for (let i = 0; i < length; i += 1) out.push(peak - 4 + next() * 6);

      const dip = 3 + Math.floor(next() * 4);

      for (let i = 0; i < dip; i += 1) out.push(peak - 15 - next() * 10);
    }

    const gap = 6 + Math.floor(next() * 10);

    for (let i = 0; i < gap; i += 1) out.push(floor + next() * 3);
  }

  return out.slice(0, seconds * second);
}

/** A steady level with a little flutter, like many people talking far off. */
function babble(level: number, seconds: number, seed: number): number[] {
  const next = random(seed);

  return Array.from({ length: seconds * second }, () => level - 3 + next() * 6);
}

/** Two sources in the same room: the louder one wins each block (close enough in dB). */
function mix(a: number[], b: number[]): number[] {
  return a.map((level, i) => Math.max(level, b[i] ?? -100));
}

/** `paused` gives the blocks (by index) during which the agent speaks. */
function run(levels: number[], enabled = true, paused: (index: number) => boolean = () => false) {
  let index = 0;
  const gate = createGate({ enabled: () => enabled, paused: () => paused(index) });
  const readings: GateReading[] = [];

  for (const level of levels) {
    const reading = gate.next(level);

    index += 1;

    if (reading) readings.push(reading);
  }

  return readings;
}

/** Share of blocks in [from, to) seconds (of the input) that the gate let through. */
function openShare(readings: GateReading[], from: number, to: number) {
  const part = readings.slice(from * second, to * second);

  return part.filter((reading) => reading.open).length / Math.max(1, part.length);
}

/** Share of the speaker's loud blocks (syllables) in [from, to) seconds that got through. */
function passedSyllables(
  levels: number[],
  readings: GateReading[],
  peak: number,
  from: number,
  to: number,
) {
  let loud = 0;
  let passed = 0;

  for (let i = from * second; i < Math.min(to * second, readings.length); i += 1) {
    if ((levels[i] ?? -100) < peak - 6) continue;
    loud += 1;

    if (readings[i]?.open) passed += 1;
  }

  return passed / Math.max(1, loud);
}

test("speech over a quiet room passes whole, and the gate closes in the pauses", () => {
  const levels = [...babble(-62, 1, 1), ...speech(-24, -62, 8, 2), ...babble(-62, 3, 3)];
  const readings = run(levels);

  assert.equal(passedSyllables(levels, readings, -24, 0, 9), 1, "every syllable gets through");
  assert.ok(openShare(readings, 9.6, 12) === 0, "closed once the speaker stops");
  assert.ok(readings.slice(second).every((reading) => reading.mode === "gating"));
});

test("speech over loud babble 15 dB down: speech passes, the babble alone is cut", () => {
  const room = babble(-39, 12, 4);
  const levels = mix(room, [...speech(-24, -100, 6, 5), ...Array<number>(6 * second).fill(-100)]);
  const readings = run(levels);

  assert.ok(passedSyllables(levels, readings, -24, 1, 6) > 0.97, "the speaker gets through");
  assert.equal(openShare(readings, 7, 12), 0, "babble alone after the speaker stays out");
  assert.equal(readings.at(-1)?.mode, "gating");
});

test("babble alone, before anyone near spoke: the gate can't tell who the patient is and stays open", () => {
  const readings = run(babble(-40, 6, 6));

  assert.equal(readings.at(-1)?.speaker, undefined);
  assert.ok(readings.every((reading) => reading.open && reading.mode === "learning"));
});

test("the patient speaks, then the room talks alone for 15 s (an agent reply) and stays out", () => {
  const levels = mix(babble(-42, 22, 7), [
    ...speech(-24, -100, 5, 8),
    ...Array<number>(17 * second).fill(-100),
  ]);

  const readings = run(levels);

  assert.equal(openShare(readings, 6, 22), 0);

  // The patient answers after the long pause and still gets through.
  const after = mix(babble(-42, 4, 9), speech(-26, -100, 4, 10));
  const gate = createGate({ enabled: () => true });
  const tail: GateReading[] = [];

  for (const level of [...levels, ...after]) {
    const reading = gate.next(level);

    if (reading) tail.push(reading);
  }

  assert.ok(passedSyllables([...levels, ...after], tail, -26, 22, 26) > 0.97);
});

test("one quieter voice that comes and goes over near-silence is learned as the room", () => {
  const other = speech(-39, -70, 14, 11);
  const near = [...speech(-22, -100, 5, 12), ...Array<number>(9 * second).fill(-100)];
  const levels = mix(other, near);
  const readings = run(levels);

  assert.ok(passedSyllables(levels, readings, -22, 1, 5) > 0.97, "the patient gets through");
  assert.ok(openShare(readings, 5.6, 11) < 0.05, "the other voice alone stays out for 5 s");
  // Then the gate takes it for a patient who moved away, and lets some of it through.
  assert.ok(openShare(readings, 11, 14) > 0.2);
});

test("while the agent speaks, the room stays out however long it talks", () => {
  const other = speech(-39, -70, 18, 31);
  const near = [...speech(-22, -100, 4, 32), ...Array<number>(14 * second).fill(-100)];
  const levels = mix(other, near);
  // The agent's reply from 4.5 s to 16 s.
  const readings = run(levels, true, (index) => index >= 4.5 * second && index < 16 * second);

  assert.ok(openShare(readings, 5, 16) < 0.05);
});

test("a patient who moves the phone away (11 dB quieter) is cut for 5 s at most", () => {
  const levels = [...babble(-62, 1, 33), ...speech(-20, -62, 5, 34), ...speech(-31, -62, 15, 35)];
  const readings = run(levels);

  assert.ok(passedSyllables(levels, readings, -31, 11, 21) > 0.95);
});

test("a thump at the start isn't taken for the patient's voice", () => {
  const levels = [...babble(-62, 0.2, 36), ...Array<number>(5).fill(-10), ...babble(-62, 0.5, 37)];
  const after = speech(-25, -62, 6, 38);
  const readings = run([...levels, ...after]);

  assert.equal(passedSyllables([...levels, ...after], readings, -25, 0, 7), 1);
});

test("3 s of a louder voice, then the patient again: back within 5 s", () => {
  const levels = [
    ...babble(-62, 1, 39),
    ...speech(-25, -62, 4, 40),
    ...speech(-12, -62, 3, 41),
    ...speech(-25, -62, 12, 42),
  ];

  const readings = run(levels);

  assert.ok(passedSyllables(levels, readings, -25, 13, 20) > 0.95);
});

test("a whisper over a quiet room still gets through", () => {
  const levels = [...babble(-64, 1, 13), ...speech(-48, -64, 6, 14), ...babble(-64, 2, 15)];
  const readings = run(levels);

  assert.ok(passedSyllables(levels, readings, -48, 0, 7) > 0.97);
  assert.ok(openShare(readings, 7.6, 9) === 0);
});

test("a speaker barely above loud babble is never cut: the gate stays open", () => {
  const levels = mix(babble(-29, 8, 16), speech(-26, -100, 8, 17));
  const readings = run(levels);

  assert.ok(readings.every((reading) => reading.open));
});

test("the room grows nearly as loud as the speaker: the gate stays open and says so", () => {
  const quiet = mix(babble(-60, 4, 27), speech(-24, -100, 4, 28));
  const loud = mix(babble(-28, 8, 29), speech(-24, -100, 8, 30));
  const readings = run([...quiet, ...loud]);
  const late = readings.slice(7 * second);

  assert.ok(readings.slice(second, 4 * second).every((reading) => reading.mode === "gating"));
  assert.ok(late.every((reading) => reading.open));
  assert.ok(late.filter((reading) => reading.mode === "loud").length > late.length * 0.9);
});

test("a sudden loud noise passes, and normal speech passes again within a second", () => {
  const before = mix(babble(-45, 4, 18), speech(-25, -100, 4, 19));
  const bang = Array<number>(10).fill(-4);
  const after = mix(babble(-45, 6, 20), speech(-25, -100, 6, 21));
  const levels = [...before, ...bang, ...after];
  const readings = run(levels);
  const resumed = before.length + bang.length;

  assert.ok(readings.slice(before.length, resumed).every((reading) => reading.open));
  assert.ok(
    passedSyllables(levels, readings, -25, (resumed + second) / second, resumed / second + 6) >
      0.97,
  );
});

test("20 s of continuous speech stays open: the threshold doesn't creep up on its quiet syllables", () => {
  const levels = [...babble(-60, 1, 22), ...speech(-24, -60, 20, 23)];
  const readings = run(levels);

  assert.ok(passedSyllables(levels, readings, -24, 1, 21) === 1);

  const last = readings.at(-1);

  // Well under the speaker's quietest syllables (-28 dB).
  assert.ok(last && last.threshold < -32, `threshold ${last?.threshold}`);
});

test("a patient who talks from the very first frame isn't cut", () => {
  const levels = speech(-24, -60, 4, 24);
  const readings = run(levels);

  assert.equal(passedSyllables(levels, readings, -24, 0, 4), 1);
});

test("switched off, everything passes", () => {
  const readings = run(babble(-40, 3, 25), false);

  assert.ok(readings.every((reading) => reading.open && reading.mode === "off"));
});

test("the stream sends one frame per frame in, open audio bit for bit, closed as silence", () => {
  const frame = 1920;
  const sent: Float32Array[] = [];
  const stream = createGatedStream({ enabled: () => true, send: (out) => sent.push(out) });
  const next = random(26);
  const input: Float32Array[] = [];

  // 1 s of faint hiss, 1 s of a loud tone, 2 s of hiss.
  for (let f = 0; f < 50; f += 1) {
    const loud = f >= 12 && f < 25;

    const samples = Float32Array.from({ length: frame }, (_, i) =>
      loud ? 0.3 * Math.sin((f * frame + i) / 10) : (next() - 0.5) * 0.002,
    );

    input.push(samples);
    stream.push(samples);
  }

  const delay = gateTiming.lookahead * block;
  const flatIn = new Float32Array(input.length * frame);
  const flatOut = new Float32Array(sent.length * frame);

  for (const [i, samples] of input.entries()) flatIn.set(samples, i * frame);

  for (const [i, samples] of sent.entries()) flatOut.set(samples, i * frame);

  // The look-ahead holds back 160 ms: two 80 ms frames.
  assert.equal(sent.length, input.length - delay / frame);

  let open = 0;

  for (let i = 0; i < flatOut.length; i += 1) {
    const out = flatOut[i];

    assert.ok(out === 0 || out === flatIn[i], `sample ${i} changed`);

    if (out !== 0) open += 1;
  }

  // The tone (13 frames) and a little either side got through; the hiss after it did not.
  assert.ok(open >= 13 * frame);
  assert.ok(flatOut.slice(35 * frame).every((sample) => sample === 0));
});

test("the test page's switch turns the gate off on that page only", () => {
  assert.equal(gateOnAt("/dev/voice", false), false);
  assert.equal(gateOnAt("/dev/voice", true), true);

  // The intake on the same phone keeps the gate on, whatever was switched on the test page.
  for (const path of ["/c/demo/intake/abc", "/", "/dev/voice/", "/c/demo"]) {
    assert.equal(gateOnAt(path, false), true, path);
  }
});
