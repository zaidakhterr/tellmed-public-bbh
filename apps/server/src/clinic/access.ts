/**
 * Which appointments a staff account may see, and whether it may see their clinical part (the
 * report, quotes, transcript and body picture). The one place this rule lives: every route that
 * shows staff patient data asks here, and the list queries narrow by `appointmentScope`.
 *
 * Today a doctor sees only the appointments whose doctor is their own (a doctor account with no
 * doctor sees none); admin and reception see every appointment of their clinic. Every account
 * that sees an appointment sees its clinical part. The clinic itself is checked by the queries
 * (each filters by the staff member's clinic), not here.
 */
import type { StaffRole } from "../db/sessions.ts";

export type StaffViewer = { role: StaffRole; doctorId: string | null };

/** The roles that see the clinical part of an appointment they may see. */
const clinicalRoles: readonly StaffRole[] = ["admin", "reception", "doctor"];

/**
 * The appointments a list may hold: every doctor's of the clinic, or one doctor's. A doctor
 * account without a doctor gets `doctorId: null`, which matches no appointment.
 */
export type AppointmentScope =
  | { everyDoctor: true }
  | { everyDoctor: false; doctorId: string | null };

export function appointmentScope(viewer: StaffViewer): AppointmentScope {
  if (viewer.role === "doctor") return { everyDoctor: false, doctorId: viewer.doctorId };

  return { everyDoctor: true };
}

/** Whether an appointment (or anything of its doctor's) falls in the scope. */
export function inScope(scope: AppointmentScope, doctorId: string): boolean {
  return scope.everyDoctor || (scope.doctorId !== null && scope.doctorId === doctorId);
}

export type AppointmentAccess = { appointment: boolean; clinical: boolean };

/** What the viewer may see of an appointment of the clinic with this doctor. */
export function appointmentAccess(viewer: StaffViewer, doctorId: string): AppointmentAccess {
  const appointment = inScope(appointmentScope(viewer), doctorId);

  return { appointment, clinical: appointment && clinicalRoles.includes(viewer.role) };
}

/**
 * Whether the viewer may read an intake's clinical part (its body picture), given the doctors of
 * the intake's appointments. Staff reach an intake only through an appointment they may see: a
 * doctor one of their own, admin and reception any of the clinic's. An intake with no
 * appointment is nobody's on the staff side (the patient who owns it still reads it).
 */
export function intakeClinicalAccess(viewer: StaffViewer, doctorIds: readonly string[]): boolean {
  return doctorIds.some((doctorId) => appointmentAccess(viewer, doctorId).clinical);
}
