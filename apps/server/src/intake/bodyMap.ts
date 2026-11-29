/**
 * The body picture as one machine: asked for once, asked once more after a
 * close without a mark (or before the times), then marked or declined. Stored
 * in `facts.body_map`; `unasked` is the absent key and never reaches storage.
 */
import type { BodyMapState, Facts } from "./facts.ts";

export type BodyMap = "unasked" | BodyMapState;

/**
 * `ask` and `ask_again`: the agent's two lines. `mark`: Done with a mark.
 * `give_up`: the second chance passed (a second close, or a reply that isn't
 * Done). `take_back_ask` and `take_back_again`: that line was never said (the
 * patient kept talking), so it is due again.
 */
export const bodyMapEvents = [
  "ask",
  "ask_again",
  "mark",
  "give_up",
  "take_back_ask",
  "take_back_again",
] as const;

export type BodyMapEvent = (typeof bodyMapEvents)[number];

/** What happens whatever the state: a mark counts, and a taken-back line is undone. */
const always = { mark: "marked", take_back_ask: "unasked", take_back_again: "asked" } as const;

/** An event that doesn't belong to a state leaves it as it is. */
const transitions: Record<BodyMap, Record<BodyMapEvent, BodyMap>> = {
  unasked: { ...always, ask: "asked", ask_again: "unasked", give_up: "unasked" },
  asked: { ...always, ask: "asked", ask_again: "reasked", give_up: "asked" },
  reasked: { ...always, ask: "reasked", ask_again: "reasked", give_up: "declined" },
  marked: { ...always, ask: "marked", ask_again: "marked", give_up: "marked" },
  declined: { ...always, ask: "declined", ask_again: "declined", give_up: "declined" },
};

export function nextBodyMap(state: BodyMap, event: BodyMapEvent): BodyMap {
  return transitions[state][event];
}

export function bodyMapOf(facts: Facts): BodyMap {
  return facts.body_map ?? "unasked";
}

/** The facts after `event`; the same object when nothing changes. */
export function withBodyMap(facts: Facts, event: BodyMapEvent): Facts {
  const next = nextBodyMap(bodyMapOf(facts), event);

  if (next === bodyMapOf(facts)) return facts;

  return { ...facts, body_map: next === "unasked" ? undefined : next };
}
