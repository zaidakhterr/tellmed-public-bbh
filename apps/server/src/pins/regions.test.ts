import assert from "node:assert/strict";
import { test } from "node:test";
import { focusFor, regionBox, regionOf } from "./regions.ts";

function region(location: string, complaint?: string) {
  return focusFor({ location, complaint })?.region;
}

test("English and German words name the same regions", () => {
  const cases: [string, string][] = [
    ["neck", "neck-shoulders"],
    ["my neck hurts", "neck-shoulders"],
    ["Nacken", "neck-shoulders"],
    ["Nackenschmerzen", "neck-shoulders"],
    ["shoulder", "neck-shoulders"],
    ["knee", "knee-both"],
    ["Knie", "knee-both"],
    ["right knee", "knee-right"],
    ["rechtes Knie", "knee-right"],
    ["im linken Knie", "knee-left"],
    ["lower back", "lower-back"],
    ["Kreuz", "lower-back"],
    ["unterer Rücken", "lower-back"],
    ["Rückenschmerzen", "lower-back"],
    ["back", "lower-back"],
    ["upper back", "upper-back"],
    ["stomach", "abdomen"],
    ["Bauch", "abdomen"],
    ["Unterbauch", "abdomen"],
    ["head", "head"],
    ["Kopfschmerzen", "head"],
    ["chest", "chest"],
    ["Brust", "chest"],
    ["left hip", "pelvis-hips"],
    ["Hüfte", "pelvis-hips"],
    ["right wrist", "hand-right"],
    ["linke Hand", "hand-left"],
    ["left ankle", "foot-left"],
    ["rechter Fuß", "foot-right"],
    ["Schienbein", "lower-leg-both"],
    ["left thigh", "thigh-left"],
    ["Oberschenkel rechts", "thigh-right"],
    ["right elbow", "arm-right"],
    ["linker Arm", "arm-left"],
  ];

  for (const [words, expected] of cases) assert.equal(region(words), expected, words);
});

test("near misses don't match the wrong place", () => {
  // "whiplash" holds "hip"; "Steißbein" holds "Bein"; "Kreuzband" is in the knee.
  assert.equal(region("whiplash"), "neck-shoulders");
  assert.equal(region("Steißbein"), "lower-back");
  assert.equal(region("Kreuzband"), "knee-both");
  assert.equal(region("feeling warm"), undefined);
  assert.equal(region("Behandlung"), undefined);
  assert.equal(region("tired all the time"), undefined);
});

test("'right now' and 'all right' name no side", () => {
  assert.equal(region("knee, it hurts right now"), "knee-both");
  assert.equal(region("the knee, otherwise all right"), "knee-both");
});

test("the location wins over the complaint, and the side comes from the text that named the place", () => {
  assert.equal(region("neck", "pain in the left knee"), "neck-shoulders");
  assert.equal(region("", "pain in the left knee"), "knee-left");
  assert.equal(region("somewhere", "knee pain since I fell to the right"), "knee-right");
  assert.equal(focusFor({ location: "knee", complaint: "right side" })?.region, "knee-both");
  assert.equal(focusFor({}), undefined);
});

test("back-of words and back regions choose the back view", () => {
  assert.equal(focusFor({ location: "lower back" })?.view, "back");
  assert.equal(focusFor({ location: "Nacken" })?.view, "front");
  assert.equal(focusFor({ location: "back of my right knee" })?.view, "back");
  assert.equal(focusFor({ location: "rechte Wade" })?.region, "lower-leg-right");
  assert.equal(focusFor({ location: "rechte Wade" })?.view, "back");
});

test("the patient's right is on the viewer's left from the front, and on the right from behind", () => {
  const front = regionBox("knee-right", "front");
  const back = regionBox("knee-right", "back");

  assert.ok(front.x + front.width < 0.5, "front: right knee left of centre");
  assert.ok(back.x > 0.5, "back: right knee right of centre");
  assert.equal(focusFor({ location: "right knee" })?.box.x, front.x);
  assert.ok(regionBox("knee-left", "front").x > 0.5);
});

test("marks name the region they fall in", () => {
  const rightKnee = regionBox("knee-right", "front");
  const centre = { x: rightKnee.x + rightKnee.width / 2, y: rightKnee.y + rightKnee.height / 2 };

  assert.equal(regionOf("front", [centre]), "knee-right");
  assert.equal(regionOf("front", [{ x: 0.3, y: 0.13 }]), "neck-shoulders");
  assert.equal(regionOf("back", [{ x: 0.5, y: 0.45 }]), "lower-back");
  assert.equal(regionOf("front", []), undefined);
});
