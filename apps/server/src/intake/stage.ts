/**
 * An intake's life as one machine. The stage is stored in two columns: `status`
 * (`open`, `completed`, `emergency`) and `specialty_id`, which is set when the
 * times are offered. Pure, so it is tested without Postgres.
 */
import type { Action } from "./facts.ts";

export type IntakeStatus = "open" | "completed" | "emergency";

/** `asking`: the intake questions. `offered`: the times are on screen, scheduling only. */
export const stages = ["asking", "offered", "completed", "emergency"] as const;

export type Stage = (typeof stages)[number];

/** `close`: a booking, or the patient's own finish. */
export const stageEvents = ["offer", "close", "emergency"] as const;

export type StageEvent = (typeof stageEvents)[number];

export function stageOf(row: { status: IntakeStatus; specialtyId: string | null }): Stage {
  if (row.status !== "open") return row.status;

  return row.specialtyId === null ? "asking" : "offered";
}

const refused = undefined;

/** A closed intake stays closed, and an emergency is never booked or finished. */
const transitions: Record<Stage, Record<StageEvent, Stage | undefined>> = {
  asking: { offer: "offered", close: "completed", emergency: "emergency" },
  offered: { offer: refused, close: "completed", emergency: "emergency" },
  completed: { offer: refused, close: "completed", emergency: refused },
  emergency: { offer: refused, close: refused, emergency: "emergency" },
};

/** The stage after `event`, or undefined when the event is refused in that stage. */
export function nextStage(stage: Stage, event: StageEvent): Stage | undefined {
  return transitions[stage][event];
}

/** Whether the conversation still takes turns. */
export function isOpen(stage: Stage): stage is "asking" | "offered" {
  return stage === "asking" || stage === "offered";
}

/** What a reload should show: derived from the stage, so no extra column is needed. */
export const standingAction: Record<Stage, Action> = {
  asking: "none",
  offered: "offer_slots",
  completed: "finish",
  emergency: "emergency",
};
