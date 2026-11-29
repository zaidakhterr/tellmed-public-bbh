/** Queries behind sign-in: patient links, staff sessions and staff lookup. */
import { withSql } from "@tellmed/partners/postgres";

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

/** The patient a valid, unexpired link belongs to. */
export async function patientByLink(tokenHash: string): Promise<PatientSession | undefined> {
  const rows = await withSql(
    (sql) => sql<PatientSession[]>`
      select p.id, p.clinic_id as "clinicId", c.slug as "clinicSlug", p.name, p.phone, p.language
      from patient_links l
      join patients p on p.id = l.patient_id
      join clinics c on c.id = p.clinic_id
      where l.token_hash = ${tokenHash} and l.expires_at > now()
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
