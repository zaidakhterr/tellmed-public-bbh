/** What the conversation has learnt so far, kept in `intakes.facts` (jsonb). */
import { z } from "zod";

export const languages = ["en", "de"] as const;

export type Language = (typeof languages)[number];

export const languageSchema = z.enum(languages);

export const actions = ["none", "body_map", "offer_slots", "finish", "emergency"] as const;

export type Action = (typeof actions)[number];

/** The facts the receptionist asks about, in this order. */
export const factKeys = [
  "complaint",
  "location",
  "onset",
  "character",
  "severity",
  "better_or_worse",
  "other_symptoms",
  "history",
  "medications",
  "allergies",
] as const;

export type FactKey = (typeof factKeys)[number];

/** The patient's basics for the file, kept on the patient row, each asked with one question. */
export const basicKeys = ["name", "date_of_birth", "height_weight"] as const;

export type BasicKey = (typeof basicKeys)[number];

/** The model's one follow-up of its own in an intake, recorded like a question. */
export const followUpKey = "follow_up";

/** Every question that can be recorded in `facts.asked`: the facts, the basics, the follow-up. */
export const askedKeys = [...factKeys, ...basicKeys, followUpKey] as const;

export type AskedKey = (typeof askedKeys)[number];

const optionalText = z.string().optional().catch(undefined);

/** The body picture: asked once, asked again after a close without a pin, then marked or declined. */
export const bodyMapStates = ["asked", "reasked", "marked", "declined"] as const;

export type BodyMapState = (typeof bodyMapStates)[number];

/**
 * Stored facts, read leniently: a broken value is dropped, not fatal.
 * `body_map` tracks the body picture (see `bodyMapStates`); `asked` lists the
 * questions the patient has heard (facts and basics), so none is asked twice.
 */
export const storedFacts = z
  .object({
    complaint: optionalText,
    location: optionalText,
    onset: optionalText,
    character: optionalText,
    severity: optionalText,
    better_or_worse: optionalText,
    other_symptoms: optionalText,
    history: optionalText,
    medications: optionalText,
    allergies: optionalText,
    /** An age the patient stated instead of a date of birth; never turned into a date. */
    age: optionalText,
    body_map: z.enum(bodyMapStates).optional().catch(undefined),
    asked: z.array(z.enum(askedKeys)).optional().catch(undefined),
  })
  .catch({});

export type Facts = z.infer<typeof storedFacts>;

/** What the model sends back: every key, empty when still unknown. */
export type ModelFacts = Record<FactKey, string>;

/** New non-empty values win; the model forgetting a fact never erases it. */
export function mergeFacts(previous: Facts, next: ModelFacts): Facts {
  const merged: Facts = { ...previous };

  for (const key of factKeys) {
    const value = next[key].trim();

    if (value && value !== "-") merged[key] = value;
  }

  return merged;
}
