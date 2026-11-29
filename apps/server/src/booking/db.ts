/** Queries behind booking: the intake, its doctors, their hours and appointments. */
import { type TransactionSql, withSql } from "@tellmed/partners/postgres";
import { type IntakeStatus, stageOf } from "../intake/stage.ts";
import { bookingOf, refuseBooking } from "./decision.ts";
import { type Preference, preferenceSchema } from "./preference.ts";
import type { Busy, OpeningHours } from "./slots.ts";

export type BookingIntake = {
  id: string;
  clinicId: string;
  patientId: string;
  specialtyId: string | null;
  timeZone: string;
  status: IntakeStatus;
  clinicName: string;
  preference: Preference;
};

export type Doctor = { id: string; name: string; slotMinutes: number };

/** The patient's own intake, with the clinic's time zone. */
export async function intakeOf(
  intakeId: string,
  patientId: string,
): Promise<BookingIntake | undefined> {
  const rows = await withSql(
    (sql) => sql<(BookingIntake & { rawPreference: Preference | null })[]>`
      select i.id, i.clinic_id as "clinicId", i.patient_id as "patientId",
             i.specialty_id as "specialtyId", c.timezone as "timeZone", i.status,
             c.name as "clinicName", i.slot_preference as "rawPreference"
      from intakes i join clinics c on c.id = i.clinic_id
      where i.id = ${intakeId} and i.patient_id = ${patientId}
    `,
  );

  const row = rows[0];

  if (!row) return undefined;

  const { rawPreference, ...intake } = row;

  return { ...intake, preference: preferenceSchema.parse(rawPreference ?? {}) };
}

export async function savePreference(intakeId: string, preference: Preference): Promise<void> {
  await withSql(
    (sql) =>
      sql`update intakes set slot_preference = ${sql.json(preference)} where id = ${intakeId}`,
  );
}

export type BookedAppointment = { doctorId: string; doctorName: string; startsAt: string };

/** The intake's appointment, if it has one. */
export async function appointmentOf(intakeId: string): Promise<BookedAppointment | undefined> {
  const rows = await withSql(
    (sql) => sql<{ doctorId: string; doctorName: string; startsAt: Date }[]>`
      select a.doctor_id as "doctorId", d.name as "doctorName", a.starts_at as "startsAt"
      from appointments a join doctors d on d.id = a.doctor_id
      where a.intake_id = ${intakeId}
    `,
  );

  const row = rows[0];

  return row && { ...row, startsAt: row.startsAt.toISOString() };
}

/** Doctors of the intake's specialty, or of general practice when it has none. */
export async function doctorsFor(intake: BookingIntake): Promise<Doctor[]> {
  return withSql(
    (sql) => sql<Doctor[]>`
      select d.id, d.name, d.slot_minutes as "slotMinutes"
      from doctors d join doctor_specialties ds on ds.doctor_id = d.id
      where d.clinic_id = ${intake.clinicId}
        and ds.specialty_id = coalesce(
          ${intake.specialtyId}::uuid,
          (select id from specialties where clinic_id = ${intake.clinicId} and key = 'general'))
      order by d.name
    `,
  );
}

/** Rows grouped by their doctor. */
function byDoctor<Row extends { doctorId: string }>(rows: readonly Row[]): Map<string, Row[]> {
  const groups = new Map<string, Row[]>();

  for (const row of rows) groups.set(row.doctorId, [...(groups.get(row.doctorId) ?? []), row]);

  return groups;
}

export async function hoursOf(doctorIds: readonly string[]): Promise<Map<string, OpeningHours[]>> {
  const rows = await withSql(
    (sql) => sql<(OpeningHours & { doctorId: string })[]>`
      select doctor_id as "doctorId", weekday, starts::text as starts, ends::text as ends
      from doctor_hours where doctor_id = any(${doctorIds}::uuid[])
    `,
  );

  return byDoctor(rows);
}

/** Appointments of these doctors that end after `from`. */
export async function busyOf(
  doctorIds: readonly string[],
  from: Date,
): Promise<Map<string, Busy[]>> {
  const rows = await withSql(
    (sql) => sql<(Busy & { doctorId: string })[]>`
      select doctor_id as "doctorId", starts_at as "startsAt", ends_at as "endsAt"
      from appointments
      where doctor_id = any(${doctorIds}::uuid[]) and ends_at > ${from}
    `,
  );

  return byDoctor(rows);
}

export type Booking = {
  intake: BookingIntake;
  doctorId: string;
  startsAt: Date;
  endsAt: Date;
};

/**
 * Book a slot the caller found free, once per intake, and close the intake in
 * the same transaction. The intake row is locked (`for update`, the lock an
 * emergency's update also takes, `intake/queries.ts`) and its stage read again
 * under it, so two requests for one intake can't both book, and an intake
 * marked an emergency meanwhile gets no appointment; `refuseBooking` refuses an
 * emergency intake and a second appointment; the unique (doctor, start) index
 * refuses a slot someone else took meanwhile, and the doctor's advisory lock with
 * an overlap check refuses one that overlaps a booking made meanwhile. Undefined when any of them says no.
 */
export async function insertAppointment(booking: Booking): Promise<string | undefined> {
  return withSql((sql) =>
    sql.begin(async (tx: TransactionSql) => {
      const { intake } = booking;

      const [locked = intake] = await tx<Pick<BookingIntake, "status" | "specialtyId">[]>`
        select status, specialty_id as "specialtyId" from intakes where id = ${intake.id} for update
      `;

      const existing = await tx`select id from appointments where intake_id = ${intake.id}`;

      if (refuseBooking(bookingOf(stageOf(locked), existing.length > 0), "free")) return undefined;

      // Bookings of one doctor take turns, and a slot that overlaps one booked meanwhile (by its
      // interval, not only its start) is refused: the unique index alone sees equal starts only.
      await tx`select pg_advisory_xact_lock(hashtextextended(${`doctor:${booking.doctorId}`}, 0))`;

      const overlapping = await tx`
        select id from appointments
        where doctor_id = ${booking.doctorId}
          and starts_at < ${booking.endsAt} and ends_at > ${booking.startsAt}
        limit 1`;

      if (overlapping.length > 0) return undefined;

      const rows = await tx<{ id: string }[]>`
        insert into appointments (clinic_id, intake_id, patient_id, doctor_id, starts_at, ends_at)
        values (${intake.clinicId}, ${intake.id}, ${intake.patientId}, ${booking.doctorId},
                ${booking.startsAt}, ${booking.endsAt})
        on conflict (doctor_id, starts_at) do nothing
        returning id
      `;

      const id = rows[0]?.id;

      // Closed with its appointment: an emergency turn after this finds it no longer open.
      if (id) {
        await tx`
          update intakes set status = 'completed', completed_at = coalesce(completed_at, now())
          where id = ${intake.id} and status = 'open'`;
      }

      return id;
    }),
  );
}
