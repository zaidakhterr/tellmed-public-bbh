/** Queries behind sign-in: patient links and sessions, staff sessions and staff lookup. */
import { withSql } from "@tellmed/partners/postgres";
import { sessionsKept } from "../patient/sessionRules.ts";
import { patientAgeSql } from "./patientAge.ts";

export type PatientSession = {
  id: string;
  clinicId: string;
  clinicSlug: string;
  name: string | null;
  phone: string;
  language: string | null;
};

export type StaffRole = "admin" | "reception" | "doctor";

export type StaffSession = {
  id: string;
  clinicId: string;
  clinicName: string;
  name: string;
  email: string;
  role: StaffRole;
  /** The doctor this account belongs to; null unless `role` is `doctor`. */
  doctorId: string | null;
};

/** The columns of a staff session; the query joins `staff s` and `clinics c`. */
export const staffColumns = `
  s.id, s.clinic_id as "clinicId", c.name as "clinicName", s.name, s.email, s.role,
  s.doctor_id as "doctorId"
`;

export type StaffLogin = StaffSession & { passwordHash: string };

export async function insertPatientLink(
  patientId: string,
  tokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await withSql(
    (sql) =>
      sql`insert into patient_links (token_hash, patient_id, expires_at)
          values (${tokenHash}, ${patientId}, ${expiresAt})`,
  );
}

const patientColumns = `
  p.id, p.clinic_id as "clinicId", c.slug as "clinicSlug", p.name, p.phone, p.language
`;

export type PatientLink = { patientId: string; clinicSlug: string; expiresAt: Date };

/** The link with this hash, good or expired (`patient/sessionRules.ts` decides). */
export async function linkByHash(tokenHash: string): Promise<PatientLink | undefined> {
  const rows = await withSql(
    (sql) => sql<PatientLink[]>`
      select l.patient_id as "patientId", c.slug as "clinicSlug", l.expires_at as "expiresAt"
      from patient_links l
      join patients p on p.id = l.patient_id
      join clinics c on c.id = p.clinic_id
      where l.token_hash = ${tokenHash}
    `,
  );

  return rows[0];
}

/**
 * Starts a session. Sessions of the patient that have ended go at the same time, and so do all
 * but the newest `sessionsKept` (`patient/sessionRules.ts`), the new one among them.
 */
export async function insertPatientSession(
  patientId: string,
  tokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await withSql((sql) =>
    sql.begin(async (tx) => {
      await tx`delete from patient_sessions where patient_id = ${patientId} and expires_at <= now()`;
      await tx`insert into patient_sessions (token_hash, patient_id, expires_at)
               values (${tokenHash}, ${patientId}, ${expiresAt})`;
      await tx`delete from patient_sessions
               where patient_id = ${patientId}
                 and token_hash not in (
                   select token_hash from patient_sessions
                   where patient_id = ${patientId}
                   order by created_at desc, token_hash
                   limit ${sessionsKept}
                 )`;
    }),
  );
}

export type PatientSessionRow = PatientSession & { expiresAt: Date; lastSeenAt: Date };

/** The session with this hash and its patient, good or ended (`sessionRules.ts` decides). */
export async function patientBySession(tokenHash: string): Promise<PatientSessionRow | undefined> {
  const rows = await withSql(
    (sql) => sql<PatientSessionRow[]>`
      select ${sql.unsafe(patientColumns)},
             s.expires_at as "expiresAt", s.last_seen_at as "lastSeenAt"
      from patient_sessions s
      join patients p on p.id = s.patient_id
      join clinics c on c.id = p.clinic_id
      where s.token_hash = ${tokenHash}
    `,
  );

  return rows[0];
}

export async function renewPatientSession(
  tokenHash: string,
  seenAt: Date,
  expiresAt: Date,
): Promise<void> {
  await withSql(
    (sql) => sql`
      update patient_sessions set last_seen_at = ${seenAt}, expires_at = ${expiresAt}
      where token_hash = ${tokenHash}
    `,
  );
}

export async function deletePatientSession(tokenHash: string): Promise<void> {
  await withSql((sql) => sql`delete from patient_sessions where token_hash = ${tokenHash}`);
}

/** What the clinic has on file for the patient; `age` follows the clinic's rule (`patientAge.ts`). */
export type PatientDetails = {
  dateOfBirth: string | null;
  age: number | null;
  heightCm: number | null;
  weightKg: number | null;
};

export async function patientDetails(patientId: string): Promise<PatientDetails | undefined> {
  const rows = await withSql(
    (sql) => sql<PatientDetails[]>`
      select to_char(p.date_of_birth, 'YYYY-MM-DD') as "dateOfBirth",
             ${sql.unsafe(patientAgeSql("i.facts"))} as age,
             p.height_cm as "heightCm", p.weight_kg::float8 as "weightKg"
      from patients p
      join clinics c on c.id = p.clinic_id
      -- The newest intake in which the patient stated an age.
      left join lateral (
        select facts from intakes
        where patient_id = p.id and facts->>'age' ~ '^[0-9]{1,3}$'
        order by created_at desc limit 1
      ) i on true
      where p.id = ${patientId}
    `,
  );

  return rows[0];
}

export async function staffByEmail(email: string): Promise<StaffLogin | undefined> {
  const rows = await withSql(
    (sql) => sql<StaffLogin[]>`
      select ${sql.unsafe(staffColumns)}, s.password_hash as "passwordHash"
      from staff s join clinics c on c.id = s.clinic_id
      where s.email = ${email.trim().toLowerCase()}
    `,
  );

  return rows[0];
}

export async function insertStaffSession(
  staffId: string,
  tokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await withSql(
    (sql) =>
      sql`insert into staff_sessions (token_hash, staff_id, expires_at)
          values (${tokenHash}, ${staffId}, ${expiresAt})`,
  );
}

export async function staffBySession(tokenHash: string): Promise<StaffSession | undefined> {
  const rows = await withSql(
    (sql) => sql<StaffSession[]>`
      select ${sql.unsafe(staffColumns)}
      from staff_sessions ss
      join staff s on s.id = ss.staff_id
      join clinics c on c.id = s.clinic_id
      where ss.token_hash = ${tokenHash} and ss.expires_at > now()
    `,
  );

  return rows[0];
}

export async function deleteStaffSession(tokenHash: string): Promise<void> {
  await withSql((sql) => sql`delete from staff_sessions where token_hash = ${tokenHash}`);
}
