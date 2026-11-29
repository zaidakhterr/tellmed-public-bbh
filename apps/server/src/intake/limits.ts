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

  // At the cap a continued turn is refused too: it would still run the model.
  if (patientTurns >= intakeLimits.patientTurns) return "turn_limit";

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

/**
 * When a turn sent with `continues` may really continue the patient's last turn
 * (drop the replies after it and append the words). The screen sends one only
 * while a question's reply is on its way or just arrived, so: at most
 * `parts` pieces per turn (real speech needs two or three), the reply taken back
 * at most `withinMs` old, and never one that offered the times. Otherwise the
 * words are a new patient turn, counted like any other.
 */
export const continueLimits = {
  /** Continuations of one patient turn. */
  parts: 8,
  /** The age of the reply being taken back. */
  withinMs: 60_000,
} as const;

export type Continuation = {
  /** Continuations of the last patient turn already accepted. */
  parts: number;
  /** The agent's turns after the last patient turn, oldest first, with their age (ms, by the database's clock). */
  replies: readonly { text: string; ageMs: number }[];
  /** Lines that are never taken back (the offer of the times). */
  kept: readonly string[];
};

/** Whether the continuation is honoured; false makes it a new turn. */
export function mayContinue({ parts, replies, kept }: Continuation): boolean {
  if (parts >= continueLimits.parts) return false;

  if (replies.some((reply) => kept.includes(reply.text))) return false;

  const newest = replies.at(-1);

  return !newest || newest.ageMs <= continueLimits.withinMs;
}
