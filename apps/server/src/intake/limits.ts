/**
 * How much one intake may take, pure. A normal intake is 12 to 20 patient
 * turns of a sentence or two; these limits sit far above that, so they only
 * stop a script growing a transcript (and the model work on it) without end.
 */
import type { Language } from "./facts.ts";

export const intakeLimits = {
  /** Characters in one patient turn, a continued one included (about three minutes of speech). */
  turnChars: 2000,
  /** Patient turns in one intake. */
  patientTurns: 120,
} as const;

export type LimitRefusal = "too_long" | "turn_limit";

export type TurnSize = {
  /** The text sent now. */
  text: string;
  /** The length of the patient's last turn, when this one continues it. */
  continues?: number;
  /** Patient turns already stored. */
  patientTurns: number;
};

/** Why a turn is refused before any work, or undefined when it may run. */
export function refuseTurn({ text, continues, patientTurns }: TurnSize): LimitRefusal | undefined {
  const length = continues === undefined ? text.length : continues + 1 + text.length;

  if (length > intakeLimits.turnChars) return "too_long";

  // A continued turn adds no row, so only a new one counts against the cap.
  if (continues === undefined && patientTurns >= intakeLimits.patientTurns) return "turn_limit";

  return undefined;
}

/** What the patient is told, in the intake's language. */
export const limitLines: Record<LimitRefusal, Record<Language, string>> = {
  too_long: {
    en: "That was a lot at once. Please say it again in shorter parts.",
    de: "Das war sehr viel auf einmal. Bitte sagen Sie es in kürzeren Teilen.",
  },
  turn_limit: {
    en: "This conversation has reached its length. The practice will call you to go through the rest.",
    de: "Dieses Gespräch hat seine Länge erreicht. Die Praxis ruft Sie an, um den Rest zu besprechen.",
  },
};
