/**
 * `pnpm db:list [slug]`: one clinic's appointments in DB_SCHEMA (the demo clinic by default),
 * with doctor, patient and time.
 */
import { closeSql, schemaName, withSql } from "@tellmed/partners/postgres";

type Row = {
  startsAt: string;
  clinic: string;
  doctor: string;
  patient: string | null;
  status: string;
};

if (import.meta.main) {
  const slug = process.argv.slice(2).find((arg) => !arg.startsWith("-")) ?? "demo";

  const rows = await withSql(
    (sql) => sql<Row[]>`
      select to_char(a.starts_at at time zone c.timezone, 'Dy YYYY-MM-DD HH24:MI') as "startsAt",
             c.slug as clinic, d.name as doctor, p.name as patient, a.status
      from appointments a
      join clinics c on c.id = a.clinic_id
      join doctors d on d.id = a.doctor_id
      join patients p on p.id = a.patient_id
      where c.slug = ${slug}
      order by a.starts_at
    `,
  );

  console.log(`schema ${schemaName()}: ${rows.length} appointments of ${slug}`);
  console.table(rows);
  await closeSql();
}
