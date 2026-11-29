/** Queries behind the clinic's week calendar. Every one is filtered by the staff member's clinic. */
import { withSql } from "@tellmed/partners/postgres";
import { appointmentScope, inScope, type StaffViewer } from "./access.ts";
import {
  type AppointmentRow,
  appointmentColumns,
  appointmentTables,
  visibleRows,
} from "./appointments.ts";

/** `tone` is the doctor's place in the clinic's list (0 first), which picks their colour. */
export type ClinicDoctor = { id: string; name: string; tone: number };

/**
 * The clinic's doctors by name that this viewer may see. Each keeps the place the clinic-wide
 * order gives them, so a doctor's colour is the same in every account.
 */
export async function clinicDoctors(
  clinicId: string,
  viewer: StaffViewer,
): Promise<ClinicDoctor[]> {
  const doctors = await withSql(
    (sql) => sql<{ id: string; name: string }[]>`
      select id, name from doctors where clinic_id = ${clinicId} order by name, id
    `,
  );

  const scope = appointmentScope(viewer);
  const visible: ClinicDoctor[] = [];

  for (const [tone, doctor] of doctors.entries()) {
    if (inScope(scope, doctor.id)) visible.push({ ...doctor, tone });
  }

  return visible;
}

/** Opening hours per weekday (1 Monday to 7 Sunday): the earliest start and latest end, `HH:MM`. */
export type DayHours = { weekday: number; starts: string; ends: string };

type DoctorHours = DayHours & { doctorId: string };

/** The opening hours of the doctors this viewer may see. */
export async function openingHours(clinicId: string, viewer: StaffViewer): Promise<DayHours[]> {
  const rows = await withSql(
    (sql) => sql<DoctorHours[]>`
      select h.doctor_id as "doctorId", h.weekday, to_char(h.starts, 'HH24:MI') as starts,
             to_char(h.ends, 'HH24:MI') as ends
      from doctor_hours h join doctors d on d.id = h.doctor_id
      where d.clinic_id = ${clinicId}
    `,
  );

  const scope = appointmentScope(viewer);

  return dayHours(rows.filter((row) => inScope(scope, row.doctorId)));
}

/** Per weekday, the earliest start and the latest end over the given doctors' hours. */
export function dayHours(rows: readonly DayHours[]): DayHours[] {
  const days = new Map<number, DayHours>();

  for (const { weekday, starts, ends } of rows) {
    const day = days.get(weekday);

    days.set(weekday, {
      weekday,
      starts: day && day.starts < starts ? day.starts : starts,
      ends: day && day.ends > ends ? day.ends : ends,
    });
  }

  return [...days.values()].sort((a, b) => a.weekday - b.weekday);
}

/** Appointments from the start of `from` (a `YYYY-MM-DD` day in the clinic's zone) for `days` days. */
export async function appointmentsBetween(
  clinicId: string,
  from: string,
  days: number,
  viewer: StaffViewer,
): Promise<AppointmentRow[]> {
  const rows = await withSql(
    (sql) => sql<AppointmentRow[]>`
      select ${sql.unsafe(appointmentColumns)} from ${sql.unsafe(appointmentTables)}
      where a.clinic_id = ${clinicId}
        and a.starts_at >= (${from}::date::timestamp at time zone c.timezone)
        and a.starts_at < ((${from}::date + ${days}::int)::timestamp at time zone c.timezone)
      order by a.starts_at
    `,
  );

  return visibleRows(viewer, rows);
}
