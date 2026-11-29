/**
 * The patient's basics for the file: full name, date of birth, height and
 * weight. They live on the patient row, so a returning patient isn't asked
 * again. The model converts spoken forms ("five foot ten", "one eighty",
 * "12th of March 1990") into flat strings; these checks drop anything that
 * isn't plausible. A stated age is never turned into a date of birth. Pure, so
 * it is tested without Gemini or Postgres.
 */
import type { BasicKey } from "./facts.ts";

/** What the patient row holds. */
export type Basics = {
  name?: string;
  /** `YYYY-MM-DD`. */
  dateOfBirth?: string;
  heightCm?: number;
  weightKg?: number;
};

/** The model's flat answer for the basics; empty strings when the patient didn't say. */
export type ModelBasics = {
  name: string;
  date_of_birth: string;
  age: string;
  height_cm: string;
  weight_kg: string;
};

/** Which basics questions the patient row already answers. */
export type OnFile = Record<BasicKey, boolean>;

export const nothingOnFile: OnFile = { name: false, date_of_birth: false, height_weight: false };

export function onFile(basics: Basics): OnFile {
  return {
    name: Boolean(basics.name),
    date_of_birth: Boolean(basics.dateOfBirth),
    height_weight: basics.heightCm !== undefined && basics.weightKg !== undefined,
  };
}

/** A number written by the model ("180", "77.5", "77,5"); NaN for anything else. */
function numberOf(value: string): number {
  const text = value.trim().replace(",", ".");

  return /^\d+(\.\d+)?$/.test(text) ? Number(text) : Number.NaN;
}

/** A real calendar date between 1900-01-01 and `today` (both `YYYY-MM-DD`). */
export function checkDate(value: string, today: string): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());

  if (!match) return undefined;

  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year ?? 0, (month ?? 0) - 1, day ?? 0));
  const iso = date.toISOString().slice(0, 10);

  // A date like 1990-02-31 rolls over to March: not a real date.
  if (iso !== value.trim()) return undefined;

  return iso >= "1900-01-01" && iso <= today ? iso : undefined;
}

/** What the model writes when there is no name; never saved as one. */
const placeholders =
  /^(none|no|nein|unknown|unbekannt|n\/a|patient|keine?|nicht genannt|not mentioned)\.?$/i;

/** A person's name: letters, spaces, hyphens, apostrophes and dots, 2 to 100 characters. */
export function checkName(value: string): string | undefined {
  const name = value.trim().replace(/\s+/g, " ");

  if (name.length < 2 || name.length > 100 || placeholders.test(name)) return undefined;

  return /^[\p{L}][\p{L}\p{M} .'’-]*$/u.test(name) ? name : undefined;
}

/** Height in whole centimetres, 40 to 250. */
export function checkHeight(value: string): number | undefined {
  const cm = numberOf(value);

  return cm >= 40 && cm <= 250 ? Math.round(cm) : undefined;
}

/** Weight in kilograms with one decimal, 2 to 400. */
export function checkWeight(value: string): number | undefined {
  const kg = numberOf(value);

  return kg >= 2 && kg <= 400 ? Math.round(kg * 10) / 10 : undefined;
}

/** A stated age in whole years, 0 to 130, kept as text in the intake's facts. */
export function checkAge(value: string): string | undefined {
  const years = numberOf(value);

  return Number.isInteger(years) && years >= 0 && years <= 130 ? String(years) : undefined;
}

/** The checked basics, and a stated age when no date of birth came with it. */
export type CheckedBasics = { basics: Basics; age: string | undefined };

/**
 * The model's answer, checked: only plausible values survive. `age` is kept
 * only when no date of birth came with it.
 */
export function checkBasics(model: ModelBasics, today: string): CheckedBasics {
  const basics: Basics = {
    name: checkName(model.name),
    dateOfBirth: checkDate(model.date_of_birth, today),
    heightCm: checkHeight(model.height_cm),
    weightKg: checkWeight(model.weight_kg),
  };

  return { basics, age: basics.dateOfBirth ? undefined : checkAge(model.age) };
}

/** What changes on the patient row: the new valid values win, the rest stays. */
export function mergeBasics(previous: Basics, next: Basics): Basics {
  return {
    name: next.name ?? previous.name,
    dateOfBirth: next.dateOfBirth ?? previous.dateOfBirth,
    heightCm: next.heightCm ?? previous.heightCm,
    weightKg: next.weightKg ?? previous.weightKg,
  };
}

/** True when `next` adds or changes anything on the row. */
export function basicsChanged(previous: Basics, next: Basics): boolean {
  return (
    next.name !== previous.name ||
    next.dateOfBirth !== previous.dateOfBirth ||
    next.heightCm !== previous.heightCm ||
    next.weightKg !== previous.weightKg
  );
}
