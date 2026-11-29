/** The clinic's doctors as the portal shows them: one calendar colour each, from `index.css`. */
import type { InferResponseType } from "hono/client";
import type { api } from "../api.ts";

export type Practice = InferResponseType<typeof api.clinic.doctors.$get, 200>;

export type ClinicDoctor = Practice["doctors"][number];

/** A doctor's id, or every doctor. */
export type DoctorFilter = string;

export const allDoctors = "all";

const toneCount = 6;

/** `second`: the clinic has more doctors than colours and this one shares its colour with an
 * earlier doctor, so its dot is a ring and its calendar blocks have a dashed outline. */
export type Tone = { edge: string; soft: string; second: boolean };

/**
 * The doctor's colour: their place in the clinic's list (`tone`, from the server, the same in
 * every account, also when the list holds only the signed-in doctor) picks one of the six tokens.
 */
export function toneOf(doctors: ClinicDoctor[], doctorId: string): Tone {
  const index = doctors.find((d) => d.id === doctorId)?.tone ?? 0;

  const n = (index % toneCount) + 1;

  return {
    edge: `var(--doctor-${n})`,
    soft: `var(--doctor-${n}-soft)`,
    second: index % (toneCount * 2) >= toneCount,
  };
}

/**
 * Router state on a link to an appointment from the calendar or the list: its Back button then
 * goes back in the history (the same week, the same list) instead of always to the calendar.
 */
export const fromPortal = { inPortal: true };

/** Whether an appointment of `doctorId` passes the filter. */
export function shown(filter: DoctorFilter, doctorId: string): boolean {
  return filter === allDoctors || filter === doctorId;
}
