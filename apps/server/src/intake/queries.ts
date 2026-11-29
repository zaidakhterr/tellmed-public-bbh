/** The conversation's queries. Every read is scoped to the signed-in patient's own intake. */
import { withSql } from "@tellmed/partners/postgres";
import type { Basics } from "./basics.ts";
import { type Facts, type Language, languageSchema, storedFacts } from "./facts.ts";
import type { Report, Specialty, Turn } from "./model.ts";
import { type SaveOutcome, saveOutcome } from "./reportJob.ts";
import { type IntakeStatus, type Stage, stageOf } from "./stage.ts";

export type IntakeRow = {
  id: string;
  clinicId: string;
  status: IntakeStatus;
  /** Where the intake is in its life, read from `status` and `specialty_id` (`stage.ts`). */
  stage: Stage;
  language: Language;
  clinicLanguage: Language;
  clinicName: string;
  timeZone: string;
  facts: Facts;
  hasReport: boolean;
  /** The basics already on the patient row. */
  basics: Basics;
  /** Patient turns stored, and the length of the last one (0 without one), for `limits.ts`. */
  patientTurns: number;
  lastPatientChars: number;
};

/** The row as stored: languages unchecked, the stage still two columns, the basics nullable. */
type RawIntake = Omit<IntakeRow, "language" | "clinicLanguage" | "stage" | "basics"> & {
  language: string | null;
  patientLanguage: string | null;
  clinicLanguage: string;
  specialtyId: string | null;
  name: string | null;
  dateOfBirth: string | null;
  heightCm: number | null;
  weightKg: number | null;
};

const fallbackLanguage = languageSchema.catch("de");

/**
 * Whether the intake is this patient's: one cheap read before the intake's queue
 * and lock are taken, so nobody can make another patient's intake wait.
 */
export async function ownsIntake(patientId: string, intakeId: string): Promise<boolean> {
  const rows = await withSql(
    (sql) => sql`select 1 from intakes where id = ${intakeId} and patient_id = ${patientId}`,
  );

  return rows.length > 0;
}

/** The intake if it belongs to this patient. */
export async function findIntake(
  patientId: string,
  intakeId: string,
): Promise<IntakeRow | undefined> {
  const rows = await withSql(
    (sql) => sql<RawIntake[]>`
      select i.id, i.clinic_id as "clinicId", i.status, i.language,
             p.language as "patientLanguage", c.language as "clinicLanguage",
             c.name as "clinicName", c.timezone as "timeZone", i.facts,
             i.specialty_id as "specialtyId", (i.report is not null) as "hasReport",
             p.name, to_char(p.date_of_birth, 'YYYY-MM-DD') as "dateOfBirth", p.height_cm as "heightCm",
             p.weight_kg::float8 as "weightKg",
             (select count(*) from intake_turns t
              where t.intake_id = i.id and t.role = 'patient')::int as "patientTurns",
             coalesce((select length(t.text) from intake_turns t
              where t.intake_id = i.id and t.role = 'patient'
              order by t.id desc limit 1), 0)::int as "lastPatientChars"
      from intakes i
      join patients p on p.id = i.patient_id
      join clinics c on c.id = i.clinic_id
      where i.id = ${intakeId} and i.patient_id = ${patientId}
    `,
  );

  const row = rows[0];

  if (!row) return undefined;

  const clinicLanguage = fallbackLanguage.parse(row.clinicLanguage);

  return {
    id: row.id,
    clinicId: row.clinicId,
    status: row.status,
    stage: stageOf(row),
    language: fallbackLanguage.parse(row.language ?? row.patientLanguage ?? clinicLanguage),
    clinicLanguage,
    clinicName: row.clinicName,
    timeZone: row.timeZone,
    facts: storedFacts.parse(row.facts),
    hasReport: row.hasReport,
    patientTurns: row.patientTurns,
    lastPatientChars: row.lastPatientChars,
    basics: {
      name: row.name ?? undefined,
      dateOfBirth: row.dateOfBirth ?? undefined,
      heightCm: row.heightCm ?? undefined,
      weightKg: row.weightKg ?? undefined,
    },
  };
}

export async function listTurns(intakeId: string): Promise<Turn[]> {
  return withSql(
    (sql) => sql<Turn[]>`
      select role, text from intake_turns where intake_id = ${intakeId} order by id
    `,
  );
}

/**
 * The agent speaks first: an intake with no turns gets `text` as its first
 * turn. The row lock makes two requests at once add it only once.
 */
export async function greetOnce(intakeId: string, text: string): Promise<void> {
  await withSql((sql) =>
    sql.begin(async (tx) => {
      await tx`select id from intakes where id = ${intakeId} for update`;
      const existing = await tx`select 1 from intake_turns where intake_id = ${intakeId} limit 1`;

      if (existing.length === 0) {
        await tx`insert into intake_turns (intake_id, role, text) values (${intakeId}, 'agent', ${text})`;
      }
    }),
  );
}

/** The intake's pins and lines on the body picture. */
export async function markCount(intakeId: string): Promise<number> {
  const rows = await withSql(
    (sql) => sql<{ count: number }[]>`
      select (select count(*) from intake_pins where intake_id = ${intakeId})::int
           + (select count(*) from intake_strokes where intake_id = ${intakeId})::int as count
    `,
  );

  return rows[0]?.count ?? 0;
}

export async function addTurn(intakeId: string, role: Turn["role"], text: string): Promise<void> {
  await withSql(
    (sql) =>
      sql`insert into intake_turns (intake_id, role, text) values (${intakeId}, ${role}, ${text})`,
  );
}

/** The patient's basics, saved during the turn so a later intake doesn't ask them again. */
export async function saveBasics(patientId: string, basics: Basics): Promise<void> {
  await withSql(
    (sql) => sql`
      update patients set name = ${basics.name ?? null},
        date_of_birth = ${basics.dateOfBirth ?? null},
        height_cm = ${basics.heightCm ?? null}, weight_kg = ${basics.weightKg ?? null}
      where id = ${patientId}
    `,
  );
}

export async function setLanguage(intakeId: string, language: Language): Promise<void> {
  await withSql((sql) => sql`update intakes set language = ${language} where id = ${intakeId}`);
}

export async function saveFacts(intakeId: string, facts: Facts): Promise<void> {
  await withSql((sql) => sql`update intakes set facts = ${sql.json(facts)} where id = ${intakeId}`);
}

/** Sets the specialty by its key; the times on screen follow from it. */
export async function setSpecialty(intakeId: string, clinicId: string, key: string): Promise<void> {
  await withSql(
    (sql) => sql`
      update intakes set specialty_id = (
        select id from specialties where clinic_id = ${clinicId} and key = ${key}
      ) where id = ${intakeId}
    `,
  );
}

/**
 * Mark an open intake an emergency, under its row lock (the same one a booking
 * takes, `booking/db.ts`). False when it was no longer open: a booking closed
 * it first, so it keeps its appointment and stays completed (`stage.ts`
 * refuses completed to emergency). A booking after this sees the emergency and
 * creates no appointment. So an emergency intake never has an appointment.
 */
export async function markEmergency(intakeId: string): Promise<boolean> {
  const rows = await withSql(
    (sql) => sql`
      update intakes set status = 'emergency'
      where id = ${intakeId} and status = 'open'
        and not exists (select 1 from appointments where intake_id = ${intakeId})
      returning id
    `,
  );

  return rows.length > 0;
}

export async function markCompleted(intakeId: string): Promise<void> {
  await withSql(
    (sql) => sql`
      update intakes set status = 'completed', completed_at = coalesce(completed_at, now())
      where id = ${intakeId} and status = 'open'
    `,
  );
}

/** A claimed report job; `claim` is the claim's time as stored, which the save must still find. */
export type ReportJob = { facts: Facts; clinicLanguage: Language; claim: string };

/**
 * Claim the report job for a completed intake without a report, in one
 * statement, so only one job runs at a time. A claim older than a minute is
 * taken as dead and may be claimed again. `completedBefore` limits the claim
 * to intakes completed at least that many seconds ago (the clinic's retry).
 */
export async function claimReport(
  intakeId: string,
  completedBefore = 0,
): Promise<ReportJob | undefined> {
  const rows = await withSql(
    (sql) => sql<{ facts: Facts; clinicLanguage: string; claim: string }[]>`
      update intakes i set report_started_at = now()
      from clinics c
      where i.id = ${intakeId} and c.id = i.clinic_id
        and i.status = 'completed' and i.report is null
        and i.completed_at <= now() - make_interval(secs => ${completedBefore})
        and (i.report_started_at is null or i.report_started_at < now() - interval '1 minute')
      returning i.facts, c.language as "clinicLanguage", i.report_started_at::text as claim
    `,
  );

  const row = rows[0];

  return (
    row && {
      facts: storedFacts.parse(row.facts),
      clinicLanguage: fallbackLanguage.parse(row.clinicLanguage),
      claim: row.claim,
    }
  );
}

/**
 * Save the report only while the job still holds its claim: a runner whose
 * claim went stale and was taken by another writes nothing ("lost"), so an
 * old run can't overwrite a newer report. The claim is compared as stored
 * (text keeps the microseconds a JavaScript date would drop).
 */
export async function saveReport(
  intakeId: string,
  claim: string,
  report: Report,
  summary: string,
): Promise<SaveOutcome> {
  const rows = await withSql(
    (sql) => sql`
      update intakes set report = ${sql.json(report)}, summary = ${summary}
      where id = ${intakeId} and report is null and report_started_at = ${claim}::timestamptz
      returning id
    `,
  );

  return saveOutcome(rows.length);
}

type SpecialtyRow = { key: string; nameEn: string; nameDe: string };

export async function listSpecialties(clinicId: string, language: Language): Promise<Specialty[]> {
  const rows = await withSql(
    (sql) => sql<SpecialtyRow[]>`
      select key, name_en as "nameEn", name_de as "nameDe"
      from specialties where clinic_id = ${clinicId} order by key
    `,
  );

  return rows.map((row) => ({ key: row.key, name: language === "de" ? row.nameDe : row.nameEn }));
}
