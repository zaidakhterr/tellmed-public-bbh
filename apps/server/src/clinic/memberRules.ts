/**
 * The rules for changing a clinic's staff accounts, pure so they are unit-tested without a
 * database. `members.ts` runs them inside a transaction that has locked the clinic's admin rows.
 */
import { randomInt } from "node:crypto";
import type { StaffRole } from "../db/sessions.ts";

export const staffRoles = ["admin", "reception", "doctor"] as const satisfies readonly StaffRole[];

/** Why the server refused; the web turns each code into its own English and German line. */
export type MemberRefusal =
  /** The signed-in account is no longer an admin (another admin changed it meanwhile). */
  | "not_admin"
  /** An admin can't remove their own account or change their own role. */
  | "self"
  /** The clinic would be left without an admin. */
  | "last_admin"
  /** A doctor account needs one of the clinic's doctors. */
  | "doctor_required"
  /** That doctor isn't one of this clinic's. */
  | "doctor_unknown"
  /** That doctor already has an account. */
  | "doctor_taken";

/** A change to one account: its removal, or a new role with the doctor a doctor account links to. */
export type MemberChange =
  | { kind: "remove" }
  | { kind: "role"; role: StaffRole; doctorId?: string | null };

/**
 * Whether `actorId` may make `change` to the account `targetId`, given the ids of the clinic's
 * admins right now. Undefined means allowed.
 */
export function refuseChange(
  actorId: string,
  targetId: string,
  change: MemberChange,
  admins: readonly string[],
): MemberRefusal | undefined {
  if (!admins.includes(actorId)) return "not_admin";

  const staysAdmin = change.kind === "role" && change.role === "admin";

  // The number of admins doesn't change.
  if (staysAdmin || !admins.includes(targetId)) return undefined;

  // The target is an admin who stops being one. The actor is an admin, so only the actor's own
  // account can be the last one; then that is the more useful reason to give.
  if (admins.every((id) => id === targetId)) return "last_admin";

  if (targetId === actorId) return "self";

  return undefined;
}

/**
 * Whether `actorId` may add an account, given the clinic's admins read under lock in the same
 * transaction: an admin demoted or removed after the request's role check is refused here.
 */
export function refuseAdd(actorId: string, admins: readonly string[]): MemberRefusal | undefined {
  return admins.includes(actorId) ? undefined : "not_admin";
}

export type ClinicDoctorAccount = { id: string; accountId: string | null };

/**
 * The doctor an account of `role` links to: a doctor account needs one of the clinic's doctors
 * that has no other account (`memberId` is the account being changed, which may keep its own);
 * every other role links to none, whatever was sent.
 */
export function doctorLink(
  role: StaffRole,
  doctorId: string | null | undefined,
  doctors: readonly ClinicDoctorAccount[],
  memberId?: string,
): { doctorId: string | null } | { refusal: MemberRefusal } {
  if (role !== "doctor") return { doctorId: null };

  if (!doctorId) return { refusal: "doctor_required" };

  const doctor = doctors.find((d) => d.id === doctorId);

  if (!doctor) return { refusal: "doctor_unknown" };

  if (doctor.accountId && doctor.accountId !== memberId) return { refusal: "doctor_taken" };

  return { doctorId };
}

/** The clinic as the rules need it, read inside the transaction that holds its locks. */
export type ClinicAccounts = { admins: readonly string[]; doctors: readonly ClinicDoctorAccount[] };

/** What becomes of the account: removed, kept with a role and its doctor link, or refused. */
export type MemberOutcome =
  | { kind: "removed" }
  | { kind: "account"; role: StaffRole; doctorId: string | null }
  | { kind: "refused"; refusal: MemberRefusal };

/**
 * The one transition of a staff account: what `change` by `actorId` does to the account
 * `targetId`. The admin rules come first, then the doctor link, so an account that may not be
 * changed never learns which doctors are free.
 */
export function nextMember(
  actorId: string,
  targetId: string,
  change: MemberChange,
  clinic: ClinicAccounts,
): MemberOutcome {
  const refusal = refuseChange(actorId, targetId, change, clinic.admins);

  if (refusal) return { kind: "refused", refusal };

  switch (change.kind) {
    case "remove":
      return { kind: "removed" };
    case "role": {
      const link = doctorLink(change.role, change.doctorId, clinic.doctors, targetId);

      return "refusal" in link
        ? { kind: "refused", refusal: link.refusal }
        : { kind: "account", role: change.role, doctorId: link.doctorId };
    }
  }
}

/**
 * What adding an account with this email does, given the clinic that already has an account with
 * it (null when none does). Emails are unique over every clinic, because sign-in is by email
 * alone. A taken email in the admin's own clinic is refused (`email_taken`, the admin can see
 * that account anyway); one in another clinic is answered as if the account were made
 * (`pretend`): nothing is created, and the admin learns nothing about the other clinic.
 */
export type EmailOutcome = "create" | "email_taken" | "pretend";

export function emailOutcome(clinicId: string, holderClinicId: string | null): EmailOutcome {
  if (holderClinicId === null) return "create";

  return holderClinicId === clinicId ? "email_taken" : "pretend";
}

/** Emails are stored trimmed and lower-cased, as the login looks them up. */
export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

// No 0/o, 1/l/i: the first password is read off a screen and typed in by someone else.
const passwordAlphabet = "abcdefghjkmnpqrstuvwxyz23456789";

/** A first password like `k7mq-p4tx-9zrw`: 12 random characters, about 59 bits. */
export function firstPassword(): string {
  const groups = Array.from({ length: 3 }, () =>
    Array.from({ length: 4 }, () => passwordAlphabet[randomInt(passwordAlphabet.length)]).join(""),
  );

  return groups.join("-");
}
