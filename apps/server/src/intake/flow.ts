/**
 * The rules that keep a conversation on its happy path, whatever the model
 * says. The questions come first, in a fixed order, each asked once: a fact
 * the patient has heard the question for is never asked again, answered or
 * not. The body picture is asked for early. Only when every question has been
 * asked and the body picture is marked or declined are the times offered, and
 * after that no intake question follows. Pure, so it is tested without Gemini.
 */
import type { OnFile } from "./basics.ts";
import { bodyMapOf, withBodyMap } from "./bodyMap.ts";
import {
  type Action,
  type AskedKey,
  type BasicKey,
  basicKeys,
  type FactKey,
  type Facts,
  followUpKey,
  type Language,
} from "./facts.ts";

/** From this patient turn on the body picture is asked for if the model hasn't. */
export const bodyMapByTurn = 2;

/** The medical questions asked before the times, in order. `history` is left to the doctor. */
export const questionOrder = [
  "complaint",
  "location",
  "onset",
  "character",
  "severity",
  "better_or_worse",
  "other_symptoms",
  "medications",
  "allergies",
] as const satisfies readonly FactKey[];

/**
 * Every question before the times: the medical ones, then the basics for the
 * file (full name, date of birth, height and weight together), each skipped
 * when the patient row already has it.
 */
export const allQuestions = [...questionOrder, ...basicKeys] as const;

export type QuestionKey = (typeof allQuestions)[number];

type Lines = Record<Language, string>;

/** The fixed question for each fact, used whenever the model's own line asks something else. */
export const questions: Record<QuestionKey, Lines> = {
  complaint: {
    en: "What is troubling you?",
    de: "Welche Beschwerden haben Sie?",
  },
  location: {
    en: "Where exactly on your body is it?",
    de: "Wo genau am Körper ist es?",
  },
  onset: {
    en: "Since when have you had it, and has it changed?",
    de: "Seit wann haben Sie das, und hat es sich verändert?",
  },
  character: {
    en: "How does it feel, for example sharp, dull or burning?",
    de: "Wie fühlt es sich an, zum Beispiel stechend, dumpf oder brennend?",
  },
  severity: {
    en: "How strong is it, from 0 to 10?",
    de: "Wie stark ist es, von 0 bis 10?",
  },
  better_or_worse: {
    en: "Does anything make it better or worse?",
    de: "Macht etwas es besser oder schlimmer?",
  },
  other_symptoms: {
    en: "Have you noticed anything else?",
    de: "Ist Ihnen sonst noch etwas aufgefallen?",
  },
  medications: {
    en: "Do you take any medicines?",
    de: "Nehmen Sie Medikamente?",
  },
  allergies: {
    en: "Do you have any allergies?",
    de: "Haben Sie Allergien?",
  },
  name: {
    en: "What is your full name?",
    de: "Wie ist Ihr vollständiger Name?",
  },
  date_of_birth: {
    en: "What is your date of birth?",
    de: "Wie ist Ihr Geburtsdatum?",
  },
  height_weight: {
    en: "How tall are you, and how much do you weigh?",
    de: "Wie groß sind Sie, und wie viel wiegen Sie?",
  },
};

export const lines = {
  /** Said before the first basics question of an intake, in the same line. */
  basicsBridge: {
    en: "Just a few details for your file.",
    de: "Noch ein paar Angaben für Ihre Akte.",
  },
  bodyMap: {
    en: "Could you show me on the body picture where it is? Tap the spot, then press Done.",
    de: "Können Sie mir auf dem Körperbild zeigen, wo es ist? Tippen Sie auf die Stelle und dann auf Fertig.",
  },
  /** Once, after the patient closed the body picture without a pin, or before the times. */
  bodyMapAgain: {
    en: "If you can, please tap Show on body and mark the spot. If you can't, just tell me.",
    de: "Wenn Sie können, tippen Sie bitte auf Am Körper zeigen und markieren Sie die Stelle. Wenn nicht, sagen Sie es einfach.",
  },
  offer: {
    en: "Thank you, that's all my questions. Here are some times you could come in.",
    de: "Vielen Dank, das waren alle meine Fragen. Hier sind einige Termine, aus denen Sie wählen können.",
  },
  /** After the offer, when the patient's words change nothing about the times. */
  pickOrAsk: {
    en: "You can tap a time on the card to book it, or tell me when suits you better.",
    de: "Sie können auf der Karte einen Termin antippen oder mir sagen, wann es Ihnen besser passt.",
  },
  emergency: {
    en: "This could be an emergency. Please call 112 now.",
    de: "Das könnte ein Notfall sein. Bitte rufen Sie jetzt die 112 an.",
  },
  greeting: {
    en: "Hello, I'm Tilda, the assistant at {clinic}. What brings you in today?",
    de: "Hallo, ich bin Tilda, die Assistenz der {clinic}. Was führt Sie heute zu uns?",
  },
} as const;

export function greeting(language: Language, clinic: string): string {
  return lines.greeting[language].replace("{clinic}", clinic);
}

/** The model's turn: its line, the fact its line asks about (or "none"), its wishes. */
export type ModelTurn = { say: string; asking: string; action: Action; specialty: string };

export type FlowState = {
  language: Language;
  /** The facts after merging this turn's answer. */
  facts: Facts;
  /** Patient turns so far, this one included. */
  patientTurns: number;
  /** Specialty keys the clinic has. */
  specialties: readonly string[];
  /** Which basics the patient row already holds, this turn's answer included. */
  onFile: OnFile;
};

/** `line` says whose words `say` is: the model's own, or a fixed line (logged, to see how often). */
export type Settled = {
  say: string;
  action: Action;
  facts: Facts;
  specialty?: string;
  line?: "model" | "fixed";
};

function isBasic(key: QuestionKey): key is BasicKey {
  return basicKeys.some((basic) => basic === key);
}

/**
 * A question counts once it was asked (an unanswered one is "not mentioned")
 * or its answer is known: in the facts for the medical ones, on the patient
 * row for the basics.
 */
function covered(facts: Facts, key: QuestionKey, onFile: OnFile): boolean {
  if (facts.asked?.includes(key)) return true;

  if (isBasic(key)) return onFile[key];

  if (facts[key]) return true;

  return key === "location" && facts.body_map === "marked";
}

/** The next question the patient hasn't heard and hasn't answered, in order. */
export function nextQuestion(facts: Facts, onFile: OnFile): QuestionKey | undefined {
  return allQuestions.find((key) => !covered(facts, key, onFile));
}

/**
 * What is due before the times, from the facts alone: the body picture, a
 * question, the body picture once more, or the offer. `first_basic`: the first
 * basics question, always said in fixed words after one short bridge.
 * `followUp`: the model's one follow-up of its own may still take this
 * question's place (the complaint is known, the medical questions are still
 * running). `bodyMapOpen`: the model may still choose to ask for the body
 * picture instead.
 */
export type Step =
  | { kind: "body_map" }
  | { kind: "question"; key: QuestionKey; followUp: boolean; bodyMapOpen: boolean }
  | { kind: "first_basic"; key: BasicKey; bodyMapOpen: boolean }
  | { kind: "body_map_again" }
  | { kind: "offer" };

/** The step due from `facts`, in which a reply that isn't Done has already ended the second chance. */
export function dueStep(facts: Facts, state: FlowState): Step {
  const key = nextQuestion(facts, state.onFile);
  const bodyMap = bodyMapOf(facts);
  const bodyMapOpen = bodyMap === "unasked";

  if (bodyMapOpen && (state.patientTurns >= bodyMapByTurn || !key)) return { kind: "body_map" };

  if (!key) return { kind: bodyMap === "asked" ? "body_map_again" : "offer" };

  if (isBasic(key)) {
    const first = !facts.asked?.some((asked) => basicKeys.some((basic) => basic === asked));

    return first
      ? { kind: "first_basic", key, bodyMapOpen }
      : { kind: "question", key, followUp: false, bodyMapOpen };
  }

  const followUp =
    key !== "complaint" && Boolean(facts.complaint) && !facts.asked?.includes(followUpKey);

  return { kind: "question", key, followUp, bodyMapOpen };
}

/** The line of a step that no answer of the model can change. */
function fixedLine(step: Exclude<Step, { kind: "question" }>, language: Language): string {
  switch (step.kind) {
    case "body_map":
      return lines.bodyMap[language];
    case "first_basic":
      return `${lines.basicsBridge[language]} ${questions[step.key][language]}`;
    case "body_map_again":
      return lines.bodyMapAgain[language];
    case "offer":
      return lines.offer[language];
  }
}

const thanks = /^(thank you|thanks|danke|vielen dank)\b[^.!?]*[.!]\s+/i;

/**
 * The model's line without an opening thank-you sentence ("Thank you, Kim. When
 * were you born?" becomes "When were you born?"): every line opening with
 * thanks is what made the conversation sound like a form.
 */
export function withoutThanks(say: string): string {
  const rest = say.trim().replace(thanks, "");

  return rest.includes("?") ? rest : say.trim();
}

/** The facts once the patient has heard the question `key`. */
function heard(facts: Facts, key: AskedKey): Facts {
  return { ...facts, asked: [...(facts.asked ?? []), key] };
}

/**
 * The line for a question: the model's one follow-up of its own (it records
 * its own key, so a take-back undoes exactly it and the due question stays
 * due), else the model's line when it asks exactly the due question, else the
 * fixed one.
 */
function askQuestion(
  step: Extract<Step, { kind: "question" }>,
  model: ModelTurn,
  facts: Facts,
  language: Language,
): Settled {
  const asking = model.asking.trim();
  const own = withoutThanks(model.say);

  if (step.followUp && asking === followUpKey && model.say.includes("?")) {
    return { say: own, line: "model", action: "none", facts: heard(facts, followUpKey) };
  }

  const kept = asking === step.key && own !== "";

  return {
    say: kept ? own : questions[step.key][language],
    line: kept ? "model" : "fixed",
    action: "none",
    facts: heard(facts, step.key),
  };
}

function pickSpecialty(wanted: string, specialties: readonly string[]): string {
  const key = wanted.trim().toLowerCase();

  if (specialties.includes(key)) return key;

  return specialties.includes("general") ? "general" : (specialties[0] ?? "general");
}

/**
 * The model's answer, corrected to what the screen should do next, before the
 * times are offered. (After the offer the turn is about scheduling only; see
 * `conversation.ts`.)
 */
export function settle(model: ModelTurn, state: FlowState): Settled {
  const { language } = state;
  const facts = withBodyMap(state.facts, "give_up");
  const due = dueStep(facts, state);
  const modelAsks = "bodyMapOpen" in due && due.bodyMapOpen && model.action === "body_map";
  const step: Step = modelAsks ? { kind: "body_map" } : due;

  switch (step.kind) {
    case "body_map":
      // Always the fixed line: the model's own line with this action often asks something else.
      return {
        say: fixedLine(step, language),
        action: "body_map",
        facts: withBodyMap(facts, "ask"),
      };
    case "question":
      return askQuestion(step, model, facts, language);
    case "first_basic":
      return {
        say: fixedLine(step, language),
        line: "fixed",
        action: "none",
        facts: heard(facts, step.key),
      };
    case "body_map_again":
      // Every question is done but the spot isn't marked: ask once more before the times.
      return {
        say: fixedLine(step, language),
        action: "body_map",
        facts: withBodyMap(facts, "ask_again"),
      };
    case "offer":
      return {
        say: fixedLine(step, language),
        action: "offer_slots",
        facts,
        specialty: pickSpecialty(model.specialty, state.specialties),
      };
  }
}

/**
 * The patient closed the body picture without a pin: ask once more, in one
 * short line. Undefined when that second chance was already given.
 */
export function bodyMapSkipped(facts: Facts, language: Language): Settled | undefined {
  if (bodyMapOf(facts) !== "asked") return undefined;

  return {
    say: lines.bodyMapAgain[language],
    action: "none",
    facts: withBodyMap(facts, "ask_again"),
  };
}

/**
 * The patient kept talking, and the agent's replies after their turn (never
 * said) were deleted: what those replies asked is due again. A deleted
 * body-picture question clears `body_map`, a deleted re-ask sets it back to
 * `asked`, and a deleted question (medical or basics) drops exactly the last
 * key of `asked`. After the offer nothing is undone.
 */
export function takeBack(facts: Facts, dropped: readonly string[], offered: boolean): Facts {
  const said = (line: Lines) => dropped.some((text) => Object.values(line).includes(text));

  if (said(lines.bodyMap)) return withBodyMap(facts, "take_back_ask");

  if (said(lines.bodyMapAgain)) return withBodyMap(facts, "take_back_again");

  if (dropped.length > 0 && !offered) return { ...facts, asked: facts.asked?.slice(0, -1) };

  return facts;
}

/**
 * What a streamed turn may show before the model has answered. `line`: a fixed
 * line that no answer of the model can change (it can only add facts, so a
 * question already covered stays covered). `expect`: the question the model's
 * own line should ask to be kept, and whether its one follow-up could be kept
 * instead. `bodyMapOpen`: the model may still choose to ask for the body
 * picture, so its `action` decides first.
 */
export type Early =
  | { line: string }
  | { expect: QuestionKey; followUp: boolean; bodyMapOpen: boolean };

/**
 * The same step as `settle`, from the facts before the model's answer (with
 * this turn's Done and take-back applied). The first basics question is said in
 * fixed words, so it is sent at once too; it is wrong only if the patient gave
 * that basic in the same breath, and then the final line corrects it.
 */
export function earlyLine(state: FlowState): Early {
  const step = dueStep(withBodyMap(state.facts, "give_up"), state);

  if (step.kind !== "question") return { line: fixedLine(step, state.language) };

  return { expect: step.key, followUp: step.followUp, bodyMapOpen: step.bodyMapOpen };
}

/**
 * The model's answer as far as it has arrived; a field is set only once it is
 * complete (the next field has started), except `say`, which grows.
 */
export type PartialTurn = { action?: string; asking?: string; say?: string; sayDone: boolean };

const openers = ["thank you", "thanks", "danke", "vielen dank"];

/** The text so far is, or could still become, a thank-you opener that `withoutThanks` may strip. */
function mayOpenWithThanks(text: string): boolean {
  const start = text.trimStart().toLowerCase();

  return openers.some((opener) => opener.startsWith(start) || start.startsWith(opener));
}

/**
 * The text to show for the model's answer so far, or undefined to show nothing
 * yet. Only a line `settle` will most likely keep is shown, already in the form
 * it is saved in: the fixed body-picture line once the model chose it, or the
 * model's own line once its `asking` is the expected question (or an allowed
 * follow-up). A line that may open with thanks is held back whole until it is
 * complete, then shown without the opener.
 */
export function provisionalLine(
  partial: PartialTurn,
  early: Extract<Early, { expect: QuestionKey }>,
  language: Language,
): string | undefined {
  if (early.bodyMapOpen) {
    if (partial.action === undefined) return undefined;

    if (partial.action.trim().toLowerCase() === "body_map") return lines.bodyMap[language];
  }

  const asking = partial.asking?.trim().toLowerCase();

  if (asking !== early.expect && !(early.followUp && asking === followUpKey)) return undefined;

  const say = partial.say ?? "";

  if (mayOpenWithThanks(say)) return partial.sayDone ? withoutThanks(say) || undefined : undefined;

  return say.trim() || undefined;
}
