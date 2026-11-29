import assert from "node:assert/strict";
import { test } from "node:test";
import { nothingOnFile, type OnFile } from "./basics.ts";
import type { Facts } from "./facts.ts";
import {
  bodyMapSkipped,
  type FlowState,
  lines,
  type ModelTurn,
  nextQuestion,
  questionOrder,
  questions,
  settle,
  takeBack,
  withoutThanks,
} from "./flow.ts";
import { mentionsEmergency } from "./phrases.ts";

const specialties = ["cardiology", "general", "orthopaedics"];

/** A returning patient: name, date of birth, height and weight are on file. */
const allOnFile: OnFile = { name: true, date_of_birth: true, height_weight: true };

function state(facts: Facts, patientTurns: number, onFile = allOnFile): FlowState {
  return { language: "en", facts, patientTurns, specialties, onFile };
}

function model(asking: string, say = "A question?", specialty = "general"): ModelTurn {
  return { say, asking, action: "none", specialty };
}

/** Every question answered, the spot marked. */
const complete: Facts = {
  complaint: "knee pain",
  location: "right knee",
  onset: "three days",
  character: "stabbing",
  severity: "6",
  better_or_worse: "worse on stairs",
  other_symptoms: "none",
  medications: "none",
  allergies: "none",
  body_map: "marked",
};

test("the first patient turn gets the model's line when it asks the question that is due", () => {
  const result = settle(model("location", "Where exactly?"), state({ complaint: "knee pain" }, 1));

  assert.equal(result.action, "none");
  assert.equal(result.say, "Where exactly?");
  assert.deepEqual(result.facts.asked, ["location"]);
});

test("a model line that asks something else is swapped for the due question", () => {
  const facts: Facts = { complaint: "knee pain", location: "knee", body_map: "marked" };
  const result = settle(model("medications", "Any medicines?"), state(facts, 3));

  assert.equal(result.say, questions.onset.en);
  assert.deepEqual(result.facts.asked, ["onset"]);
});

test("a question already asked is never asked again, answered or not", () => {
  const facts: Facts = {
    complaint: "knee pain",
    location: "knee",
    body_map: "marked",
    asked: ["onset"],
  };

  const result = settle(model("onset", "Since when?"), state(facts, 3));

  assert.equal(result.say, questions.character.en);
  assert.deepEqual(result.facts.asked, ["onset", "character"]);
});

test("the questions come in the fixed order, medicines and allergies before the times", () => {
  let facts: Facts = { body_map: "marked" };
  const heard: string[] = [];

  // The patient never answers: each question is asked once, then the times come.
  for (let turn = 1; turn <= 20; turn++) {
    const result = settle(model("none", ""), state(facts, turn));

    facts = result.facts;

    if (result.action === "offer_slots") break;
    heard.push(result.say);
  }

  const expected = questionOrder.flatMap((key) => (key === "location" ? [] : [questions[key].en]));

  assert.deepEqual(heard, expected);
});

test("a marked body picture covers where it is", () => {
  assert.equal(nextQuestion({ complaint: "knee pain", body_map: "marked" }, allOnFile), "onset");
  assert.equal(nextQuestion({ complaint: "knee pain", body_map: "asked" }, allOnFile), "location");
});

test("the body picture is asked for by the second turn, with the fixed line", () => {
  const result = settle(model("onset"), state({ complaint: "knee pain" }, 2));

  assert.equal(result.action, "body_map");
  assert.equal(result.say, lines.bodyMap.en);
  assert.equal(result.facts.body_map, "asked");
  assert.equal(result.facts.asked, undefined, "the model's question was never heard");
});

test("the model's own body-picture turn gets the fixed line", () => {
  const result = settle(
    {
      say: "Does anything make it better or worse?",
      asking: "none",
      action: "body_map",
      specialty: "",
    },
    state({ complaint: "knee pain" }, 1),
  );

  assert.equal(result.action, "body_map");
  assert.equal(result.say, lines.bodyMap.en);
});

test("no times before the body picture: asked once more, then a reply that isn't Done declines", () => {
  const { body_map: _, ...facts } = complete;

  const first = settle(model("none"), state(facts, 6));

  assert.equal(first.action, "body_map");
  assert.equal(first.say, lines.bodyMap.en);

  const second = settle(model("none"), state(first.facts, 7));

  assert.equal(second.action, "body_map");
  assert.equal(second.say, lines.bodyMapAgain.en);
  assert.equal(second.facts.body_map, "reasked");

  const third = settle(model("none"), state(second.facts, 8));

  assert.equal(third.action, "offer_slots");
  assert.equal(third.facts.body_map, "declined");
});

test("closing the body picture without a pin asks once more, then never again", () => {
  const again = bodyMapSkipped({ complaint: "knee pain", body_map: "asked" }, "de");

  assert.equal(again?.say, lines.bodyMapAgain.de);
  assert.equal(again?.facts.body_map, "reasked");
  assert.equal(bodyMapSkipped({ body_map: "reasked" }, "de"), undefined);
  assert.equal(bodyMapSkipped({ body_map: "marked" }, "de"), undefined);
});

test("the times come with the fixed line once every question is done", () => {
  const result = settle(model("none", "Pick a time from the screen."), state(complete, 9));

  assert.equal(result.action, "offer_slots");
  assert.equal(result.say, lines.offer.en);
});

test("the model's specialty is kept when the clinic has it, else general practice", () => {
  assert.equal(
    settle(model("none", "", "Orthopaedics"), state(complete, 9)).specialty,
    "orthopaedics",
  );
  assert.equal(settle(model("none", "", "dermatology"), state(complete, 9)).specialty, "general");
});

test("the phrase list catches emergencies in both languages", () => {
  assert.ok(mentionsEmergency("I have crushing chest pain and can't breathe"));
  assert.ok(mentionsEmergency("I can’t breathe"));
  assert.ok(mentionsEmergency("Ich bekomme keine Luft"));
  assert.ok(mentionsEmergency("Ich habe starke Brustschmerzen"));
  assert.ok(mentionsEmergency("My lips are turning blue and I am gasping for air"));
  assert.ok(mentionsEmergency("Meine Lippen werden blau und ich ringe nach Luft"));
});

test("the phrase list leaves ordinary pain alone", () => {
  assert.ok(!mentionsEmergency("My right knee hurts, about 8 out of 10, since jogging"));
  assert.ok(!mentionsEmergency("Mein Rücken tut seit einer Woche weh"));
});

/** Answer nothing until the times come; returns every line said before them. */
function untilOffer(facts: Facts, onFile: OnFile, firstTurn = 1) {
  const heard: string[] = [];
  let current = facts;

  for (let turn = firstTurn; turn <= firstTurn + 20; turn++) {
    const result = settle(model("none", ""), state(current, turn, onFile));

    current = result.facts;

    if (result.action === "offer_slots") return { heard, facts: current, offered: true };
    heard.push(result.say);
  }

  return { heard, facts: current, offered: false };
}

test("a new patient is asked name, date of birth, height and weight after the medical questions", () => {
  const { heard, facts, offered } = untilOffer({ body_map: "marked" }, nothingOnFile);
  const medical = questionOrder.flatMap((key) => (key === "location" ? [] : [questions[key].en]));

  assert.ok(offered);
  assert.deepEqual(heard, [
    ...medical,
    `${lines.basicsBridge.en} ${questions.name.en}`,
    questions.date_of_birth.en,
    questions.height_weight.en,
  ]);
  assert.deepEqual(facts.asked?.slice(-3), ["name", "date_of_birth", "height_weight"]);
});

test("a patient whose row holds all the basics is asked none of them", () => {
  const { heard, offered } = untilOffer({ body_map: "marked" }, allOnFile);

  assert.ok(offered);
  assert.ok(!heard.some((line) => line.includes(questions.name.en)));
  assert.ok(!heard.includes(questions.date_of_birth.en));
  assert.ok(!heard.includes(questions.height_weight.en));
});

test("a name given early is on file: the bridge leads into the next missing basic", () => {
  const onFile: OnFile = { ...nothingOnFile, name: true };
  const result = settle(model("none"), state({ ...complete, asked: [] }, 9, onFile));

  assert.equal(result.say, `${lines.basicsBridge.en} ${questions.date_of_birth.en}`);
  assert.deepEqual(result.facts.asked, ["date_of_birth"]);
});

test("the model's own basics line is kept after the first one, when it asks the due basic", () => {
  const result = settle(
    model("date_of_birth", "And when were you born?"),
    state({ ...complete, asked: ["name"] }, 10, nothingOnFile),
  );

  assert.equal(result.say, "And when were you born?");
  assert.deepEqual(result.facts.asked, ["name", "date_of_birth"]);
});

test("each basics question records exactly one key, so a taken-back one is asked again", () => {
  const before: Facts = { ...complete, asked: ["name"] };
  const asked = settle(model("none"), state(before, 10, nothingOnFile));

  assert.deepEqual(asked.facts.asked, ["name", "date_of_birth"]);

  // The patient kept talking: the date-of-birth line was never said, so it is due again.
  const undone = takeBack(asked.facts, [asked.say], false);

  assert.deepEqual(undone.asked, ["name"]);
  assert.equal(
    settle(model("none"), state(undone, 11, nothingOnFile)).say,
    questions.date_of_birth.en,
  );
});

test("a taken-back body-picture line clears it; after the offer nothing is undone", () => {
  assert.equal(takeBack({ body_map: "asked" }, [lines.bodyMap.de], false).body_map, undefined);
  assert.equal(takeBack({ body_map: "reasked" }, [lines.bodyMapAgain.en], false).body_map, "asked");
  assert.deepEqual(takeBack({ asked: ["name"] }, ["Here are times."], true).asked, ["name"]);
});

test("the times never come before the basics, even when the model offers them", () => {
  let facts: Facts = { ...complete, asked: [] };

  for (const [turn, key] of (["name", "date_of_birth", "height_weight"] as const).entries()) {
    const result = settle(
      { say: "Here are times.", asking: "none", action: "offer_slots", specialty: "general" },
      state(facts, 9 + turn, nothingOnFile),
    );

    assert.equal(result.action, "none");
    assert.equal(result.facts.asked?.at(-1), key);
    facts = result.facts;
  }

  assert.equal(settle(model("none"), state(facts, 12, nothingOnFile)).action, "offer_slots");
});

test("the body picture is asked once more only after the basics, then the times", () => {
  const { body_map: _, ...facts } = complete;
  const { heard } = untilOffer({ ...facts, body_map: "asked" }, nothingOnFile, 9);

  assert.deepEqual(heard, [
    `${lines.basicsBridge.en} ${questions.name.en}`,
    questions.date_of_birth.en,
    questions.height_weight.en,
    lines.bodyMapAgain.en,
  ]);
});

test("the model may ask one follow-up of its own, once, and the due question stays due", () => {
  const facts: Facts = { complaint: "neck pain, tingling", body_map: "marked", asked: ["onset"] };
  const own = settle(model("follow_up", "Does it spread into your arm or hand?"), state(facts, 4));

  assert.equal(own.say, "Does it spread into your arm or hand?");
  assert.deepEqual(own.facts.asked, ["onset", "follow_up"]);

  const again = settle(model("follow_up", "Does it get worse at night?"), state(own.facts, 5));

  assert.equal(again.say, questions.character.en, "only one follow-up per intake");
  assert.deepEqual(again.facts.asked, ["onset", "follow_up", "character"]);

  // Taken back, it records nothing, so the due question is still due.
  assert.deepEqual(takeBack(own.facts, [own.say], false).asked, ["onset"]);
});

test("no follow-up before the complaint is known or during the basics", () => {
  const early = settle(model("follow_up", "Is it sharp?"), state({ body_map: "marked" }, 1));

  assert.equal(early.say, questions.complaint.en);

  const basics = settle(
    model("follow_up", "Is it sharp?"),
    state({ ...complete, asked: ["name"] }, 10, nothingOnFile),
  );

  assert.equal(basics.say, questions.date_of_birth.en);
});

test("an opening thank-you sentence is dropped from the model's line", () => {
  assert.equal(withoutThanks("Thank you, Kim. When were you born?"), "When were you born?");
  assert.equal(withoutThanks("Vielen Dank. Wie groß sind Sie?"), "Wie groß sind Sie?");
  assert.equal(
    withoutThanks("Two days, okay. How does it feel?"),
    "Two days, okay. How does it feel?",
  );
  assert.equal(withoutThanks("Thanks for that."), "Thanks for that.", "nothing left to ask: kept");
  assert.equal(
    settle(model("location", "Thanks. Where exactly?"), state({ complaint: "pain" }, 1)).say,
    "Where exactly?",
  );
});
