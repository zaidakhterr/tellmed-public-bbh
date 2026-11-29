/**
 * A clinic's staff accounts, for its admin. Every query names the admin's own clinic; an id of
 * another clinic's account finds nothing. Changes run in one transaction that locks the clinic's
 * admin rows first, so two admins changing each other at once can't leave the clinic without one.
 */
import { randomUUID } from "node:crypto";
import { type TransactionSql, withSql } from "@tellmed/partners/postgres";
import type { StaffRole } from "../db/sessions.ts";
import { hashPassword } from "../session.ts";
import {
  doctorLink,
  emailOutcome,
  firstPassword,
  type MemberChange,
  type MemberRefusal,
  nextMember,
  normaliseEmail,
  refuseAdd,
} from "./memberRules.ts";

export type Member = {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  doctorId: string | null;
  doctorName: string | null;
};

export type MemberDoctor = { id: string; name: string; accountId: string | null };

const memberColumns = `
  s.id, s.name, s.email, s.role, s.doctor_id as "doctorId", d.name as "doctorName"
`;

/** The clinic's accounts: admins first, then reception, then doctors, each by name. */
export async function clinicMembers(clinicId: string): Promise<Member[]> {
  return withSql(
    (sql) => sql<Member[]>`
      select ${sql.unsafe(memberColumns)}
      from staff s left join doctors d on d.id = s.doctor_id
      where s.clinic_id = ${clinicId}
      order by case s.role when 'admin' then 0 when 'reception' then 1 else 2 end, s.name, s.id
    `,
  );
}

async function doctorAccounts(tx: TransactionSql, clinicId: string): Promise<MemberDoctor[]> {
  return tx<MemberDoctor[]>`
    select d.id, d.name, (select s.id from staff s where s.doctor_id = d.id limit 1) as "accountId"
    from doctors d
    where d.clinic_id = ${clinicId}
    order by d.name, d.id
  `;
}

/** The clinic's doctors, each with the account that belongs to it (if any). */
export async function memberDoctors(clinicId: string): Promise<MemberDoctor[]> {
  return withSql((sql) => sql.begin((tx: TransactionSql) => doctorAccounts(tx, clinicId)));
}

async function memberById(
  tx: TransactionSql,
  clinicId: string,
  id: string,
): Promise<Member | undefined> {
  const rows = await tx<Member[]>`
    select ${tx.unsafe(memberColumns)}
    from staff s left join doctors d on d.id = s.doctor_id
    where s.id = ${id} and s.clinic_id = ${clinicId}
  `;

  return rows[0];
}

export type NewMember = {
  name: string;
  email: string;
  role: StaffRole;
  doctorId?: string | null;
};

export type AddResult =
  | { kind: "added"; member: Member; password: string }
  | { kind: "refused"; refusal: MemberRefusal }
  | { kind: "email_taken" };

/**
 * Add an account with a generated first password; only its scrypt hash is stored. An email that
 * another clinic's account holds gets the answer a new account gets (a member and a password),
 * but nothing is created (`emailOutcome`): the admin can't learn which addresses other clinics
 * use. The doctor rules run first, so that case is refused exactly as a fresh email would be.
 */
export async function addMember(
  clinicId: string,
  actorId: string,
  input: NewMember,
): Promise<AddResult> {
  const password = firstPassword();
  const passwordHash = await hashPassword(password);
  const email = normaliseEmail(input.email);
  const name = input.name.trim();

  return withSql((sql) =>
    sql.begin(async (tx: TransactionSql): Promise<AddResult> => {
      // The actor is still an admin: checked under the same lock a role change takes.
      const admins = await tx<{ id: string }[]>`
        select id from staff where clinic_id = ${clinicId} and role = 'admin' for update
      `;

      const notAdmin = refuseAdd(
        actorId,
        admins.map((a) => a.id),
      );

      if (notAdmin) return { kind: "refused", refusal: notAdmin };

      // Locks the doctors, so two adds can't link the same doctor.
      await tx`select id from doctors where clinic_id = ${clinicId} for update`;

      const doctors = await doctorAccounts(tx, clinicId);
      const link = doctorLink(input.role, input.doctorId, doctors);

      if ("refusal" in link) return { kind: "refused", refusal: link.refusal };

      const holder = await tx<{ clinicId: string }[]>`
        select clinic_id as "clinicId" from staff where email = ${email}
      `;

      const outcome = emailOutcome(clinicId, holder[0]?.clinicId ?? null);

      if (outcome === "email_taken") return { kind: "email_taken" };

      if (outcome === "pretend") {
        // One line, without the email or the other clinic.
        console.log(`clinic ${clinicId}: member add answered without an account (email in use)`);

        const doctorName = doctors.find((d) => d.id === link.doctorId)?.name ?? null;
        const member = { id: randomUUID(), name, email, role: input.role, ...link, doctorName };

        return { kind: "added", member, password };
      }

      const rows = await tx<{ id: string }[]>`
        insert into staff (clinic_id, email, password_hash, name, role, doctor_id)
        values (${clinicId}, ${email}, ${passwordHash}, ${name}, ${input.role}, ${link.doctorId})
        on conflict (email) do nothing
        returning id
      `;

      const id = rows[0]?.id;

      // Taken between the read and the insert (two adds at once): refused like a taken one.
      if (!id) return { kind: "email_taken" };

      const member = await memberById(tx, clinicId, id);

      if (!member) throw new Error("the new account was not found");

      return { kind: "added", member, password };
    }),
  );
}

export type ChangeResult =
  | { kind: "done"; member?: Member }
  | { kind: "not_found" }
  | { kind: "refused"; refusal: MemberRefusal };

/**
 * Change an account's role (and its doctor link with it: none unless the role is doctor) or
 * remove it. The clinic's admins and the target are locked first, for a role also its doctors;
 * `nextMember` then decides. A removed account's sessions go with it (`on delete cascade`), so
 * it is signed out at once.
 */
export async function changeMember(
  clinicId: string,
  actorId: string,
  targetId: string,
  change: MemberChange,
): Promise<ChangeResult> {
  return withSql((sql) =>
    sql.begin(async (tx: TransactionSql): Promise<ChangeResult> => {
      const admins = await tx<{ id: string }[]>`
        select id from staff where clinic_id = ${clinicId} and role = 'admin' for update
      `;

      const target = await tx`
        select id from staff where id = ${targetId} and clinic_id = ${clinicId} for update
      `;

      if (target.length === 0) return { kind: "not_found" };

      if (change.kind === "role") {
        await tx`select id from doctors where clinic_id = ${clinicId} for update`;
      }

      const outcome = nextMember(actorId, targetId, change, {
        admins: admins.map((a) => a.id),
        doctors: change.kind === "role" ? await doctorAccounts(tx, clinicId) : [],
      });

      switch (outcome.kind) {
        case "refused":
          return outcome;
        case "removed":
          await tx`delete from staff where id = ${targetId} and clinic_id = ${clinicId}`;

          return { kind: "done" };
        case "account":
          // Role and link in one statement: the table checks that only a doctor has a link.
          await tx`
            update staff set role = ${outcome.role}, doctor_id = ${outcome.doctorId}
            where id = ${targetId} and clinic_id = ${clinicId}
          `;

          return { kind: "done", member: await memberById(tx, clinicId, targetId) };
      }
    }),
  );
}
