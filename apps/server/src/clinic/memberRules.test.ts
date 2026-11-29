import assert from "node:assert/strict";
import { test } from "node:test";
import type { StaffRole } from "../db/sessions.ts";
import {
  type ClinicAccounts,
  emailOutcome,
  type MemberChange,
  type MemberOutcome,
  type MemberRefusal,
  nextMember,
  refuseAdd,
} from "./memberRules.ts";

const admin = "a0000000-0000-4000-8000-000000000001";
const second = "a0000000-0000-4000-8000-000000000002";
const member = "a0000000-0000-4000-8000-000000000003";
const freeDoctor = "d0000000-0000-4000-8000-000000000001";
const takenDoctor = "d0000000-0000-4000-8000-000000000002";
const elsewhere = "d0000000-0000-4000-8000-000000000009";

const doctors = [
  { id: freeDoctor, accountId: null },
  { id: takenDoctor, accountId: second },
];

const one: ClinicAccounts = { admins: [admin], doctors };
const two: ClinicAccounts = { admins: [admin, second], doctors };
const remove: MemberChange = { kind: "remove" };
const refused = (refusal: MemberRefusal): MemberOutcome => ({ kind: "refused", refusal });

function account(role: StaffRole, doctorId: string | null = null): MemberOutcome {
  return { kind: "account", role, doctorId };
}

function role(to: StaffRole, doctorId?: string): MemberChange {
  return { kind: "role", role: to, doctorId };
}

/** Actor, target, the change, the clinic, and what becomes of the target. */
const table: [string, string, MemberChange, ClinicAccounts, MemberOutcome][] = [
  [admin, member, remove, one, { kind: "removed" }],
  [admin, member, role("admin"), one, account("admin")],
  [admin, member, role("reception"), one, account("reception")],
  [admin, member, role("reception", freeDoctor), one, account("reception")],
  [admin, member, role("doctor", freeDoctor), one, account("doctor", freeDoctor)],
  [admin, member, role("doctor"), one, refused("doctor_required")],
  [admin, member, role("doctor", elsewhere), one, refused("doctor_unknown")],
  [admin, member, role("doctor", takenDoctor), one, refused("doctor_taken")],
  [admin, second, role("doctor", takenDoctor), two, account("doctor", takenDoctor)],
  [admin, second, remove, two, { kind: "removed" }],
  [admin, second, role("reception"), two, account("reception")],
  [admin, admin, role("admin"), one, account("admin")],
  [admin, admin, remove, two, refused("self")],
  [admin, admin, role("reception"), two, refused("self")],
  [admin, admin, remove, one, refused("last_admin")],
  [admin, admin, role("doctor", freeDoctor), one, refused("last_admin")],
  [member, second, remove, two, refused("not_admin")],
  // The admin rules come first: a refused actor learns nothing about the doctors.
  [member, second, role("doctor", takenDoctor), two, refused("not_admin")],
];

test("every transition of a staff account", () => {
  for (const [actor, target, change, clinic, outcome] of table) {
    assert.deepEqual(nextMember(actor, target, change, clinic), outcome);
  }
});

const ownClinic = "c0000000-0000-4000-8000-000000000001";
const otherClinic = "c0000000-0000-4000-8000-000000000002";

test("a new account's email: free is created, own clinic's is refused, another's is pretended", () => {
  const cases: [string | null, string][] = [
    [null, "create"],
    [ownClinic, "email_taken"],
    [otherClinic, "pretend"],
  ];

  for (const [holder, outcome] of cases) assert.equal(emailOutcome(ownClinic, holder), outcome);
});

test("adding an account: only an admin of the clinic at that moment", () => {
  assert.equal(refuseAdd(admin, [admin, second]), undefined);
  // Demoted or removed between the request's role check and the insert.
  assert.equal(refuseAdd(member, [admin, second]), "not_admin");
  assert.equal(refuseAdd(admin, []), "not_admin");
});
