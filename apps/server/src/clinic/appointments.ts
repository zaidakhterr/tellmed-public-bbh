/** Queries behind the clinic portal. Every one is filtered by the staff member's clinic. */
import { withSql } from "@tellmed/partners/postgres";
import { z } from "zod";
import { patientAgeSql } from "../db/patientAge.ts";
import type { IntakeStatus } from "../intake/stage.ts";
import { appointmentAccess, type StaffViewer } from "./access.ts";

/** A jsonb value as postgres returns it. */
type Json = z.infer<ReturnType<typeof z.json>>;

export type AppointmentRow = {
  id: string;
  startsAt: Date;
  endsAt: Date;
  status: string;
  patientName: string | null;
  doctorName: string;
  doctorId: string;
  intakeId: string | null;
  intakeStatus: IntakeStatus | null;
  summary: string | null;
};

/**
 * The report's fixed fields. Model-written reports may miss some or use other
 * types, so every field is optional and loose.
 */
/** A non-empty text or a number shown as text; null, "" and anything else count as absent. */
const text = z
  .union([z.string().trim().min(1), z.number().transform(String)])
  .optional()
  .catch(undefined);

/** 0 to 10, as a number or a numeric string; null or anything else counts as absent. */
const severity = z
  .union([z.number(), z.string().trim().min(1).transform(Number)])
  .pipe(z.number().min(0).max(10))
  .optional()
  .catch(undefined);

const reportFields = z.object({
  main_complaint: text,
  onset_and_course: text,
  character: text,
  severity,
  better_or_worse_with: text,
  other_symptoms: text,
  history: text,
  medications: text,
  allergies: text,
  red_flags_mentioned: text,
  patient_quotes: z.array(z.string().trim().min(1)).catch([]),
});

export type Report = z.infer<typeof reportFields>;

/** Reads a stored report (or nothing yet) into the fixed fields. */
export function readReport(raw: Json | null): Report | null {
  if (raw === null) return null;

  const parsed = reportFields.safeParse(raw);

  return parsed.success ? parsed.data : null;
}

const factsRecord = z.record(
  z.string(),
  z.union([z.string(), z.json().transform((value) => JSON.stringify(value))]),
);

/** The engine's facts as strings for display (anything not a string as JSON). */
export function readFacts(raw: Json | null): Record<string, string> {
  const parsed = factsRecord.safeParse(raw);

  return parsed.success ? parsed.data : {};
}

export const appointmentColumns = `
  a.id, a.starts_at as "startsAt", a.ends_at as "endsAt", a.status,
  a.doctor_id as "doctorId",
  coalesce(p.name, p.phone) as "patientName", d.name as "doctorName",
  i.id as "intakeId", i.status as "intakeStatus", i.summary
`;

/**
 * The tables those columns (and the clinic's time zone, `c.timezone`) come from. Every join
 * names the appointment's clinic as well as the id, so a row of another clinic is never read
 * through an appointment, even one linked to it by mistake (migration 009 also refuses such a
 * link): the patient and doctor must be the clinic's, and so must the intake, which must also be
 * the appointment's patient's.
 */
export const appointmentTables = `
  appointments a
  join clinics c on c.id = a.clinic_id
  join patients p on p.id = a.patient_id and p.clinic_id = a.clinic_id
  join doctors d on d.id = a.doctor_id and d.clinic_id = a.clinic_id
  left join intakes i on i.id = a.intake_id and i.clinic_id = a.clinic_id
    and i.patient_id = a.patient_id
`;

/**
 * The clinic's appointments from the start of today (in the clinic's time
 * zone) onwards, so one that has just begun stays on the list.
 */
export async function upcomingAppointments(
  clinicId: string,
  viewer: StaffViewer,
): Promise<AppointmentRow[]> {
  const rows = await withSql(
    (sql) => sql<AppointmentRow[]>`
      select ${sql.unsafe(appointmentColumns)} from ${sql.unsafe(appointmentTables)}
      where a.clinic_id = ${clinicId}
        and a.starts_at >= (date_trunc('day', now() at time zone c.timezone) at time zone c.timezone)
      order by a.starts_at
    `,
  );

  return visibleRows(viewer, rows);
}

/**
 * The rows this viewer may see (`clinic/access.ts`), without the summary where the viewer may
 * not see the clinical part.
 */
export function visibleRows(
  viewer: StaffViewer,
  rows: readonly AppointmentRow[],
): AppointmentRow[] {
  const visible: AppointmentRow[] = [];

  for (const row of rows) {
    const access = appointmentAccess(viewer, row.doctorId);

    if (!access.appointment) continue;
    visible.push(access.clinical ? row : { ...row, summary: null });
  }

  return visible;
}

export async function clinicTimezone(clinicId: string): Promise<string> {
  const rows = await withSql(
    (sql) => sql<{ timezone: string }[]>`select timezone from clinics where id = ${clinicId}`,
  );

  return rows[0]?.timezone ?? "Europe/Berlin";
}

/** The patient's basics for the header: from the patient row, or a stated age from the intake. */
type PatientBasics = {
  phone: string;
  dateOfBirth: string | null;
  age: number | null;
  heightCm: number | null;
  weightKg: number | null;
};

type DetailRow = AppointmentRow &
  PatientBasics & {
    report: Json | null;
    facts: Json | null;
    intakeLanguage: string | null;
  };

export type Turn = { id: string; role: "patient" | "agent"; text: string; createdAt: Date };

export type AppointmentDetail = AppointmentRow &
  PatientBasics & {
    intakeLanguage: string | null;
    report: Report | null;
    facts: Record<string, string>;
    turns: Turn[];
    /** Whether the viewer sees the clinical part; without it report, facts, turns are empty. */
    clinical: boolean;
  };

/**
 * One appointment of the clinic, or undefined when it isn't the clinic's or the viewer may not
 * see it (`clinic/access.ts`); both answer the same 404.
 */
export async function appointmentDetail(
  clinicId: string,
  appointmentId: string,
  viewer: StaffViewer,
): Promise<AppointmentDetail | undefined> {
  const rows = await withSql(
    (sql) => sql<DetailRow[]>`
      select ${sql.unsafe(appointmentColumns)}, i.report, i.facts, i.language as "intakeLanguage",
             p.phone, to_char(p.date_of_birth, 'YYYY-MM-DD') as "dateOfBirth",
             ${sql.unsafe(patientAgeSql("i.facts"))} as age,
             p.height_cm as "heightCm", p.weight_kg::float8 as "weightKg"
      from ${sql.unsafe(appointmentTables)}
      where a.clinic_id = ${clinicId} and a.id = ${appointmentId}
    `,
  );

  const row = rows[0];

  if (!row) return undefined;

  const access = appointmentAccess(viewer, row.doctorId);

  if (!access.appointment) return undefined;

  if (!access.clinical) {
    return { ...row, summary: null, report: null, facts: {}, turns: [], clinical: false };
  }

  // Through the intake again, with the clinic in the SQL itself.
  const turns = row.intakeId
    ? await withSql(
        (sql) => sql<Turn[]>`
          select t.id::text as id, t.role, t.text, t.created_at as "createdAt"
          from intake_turns t join intakes i on i.id = t.intake_id
          where t.intake_id = ${row.intakeId} and i.clinic_id = ${clinicId}
          -- The column, not the text alias: as text "100" sorts before "99".
          order by t.id
        `,
      )
    : [];

  return {
    ...row,
    report: readReport(row.report),
    facts: readFacts(row.facts),
    turns: [...turns],
    clinical: true,
  };
}
