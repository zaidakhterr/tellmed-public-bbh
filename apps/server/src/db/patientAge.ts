/**
 * The patient's age, one rule for the clinic's appointment page and the patient's own details:
 * from the date of birth on the patient row, counted in the clinic's time zone, else an age the
 * patient stated in an intake (`facts.age`, digits only). SQL, for queries that have a patient
 * row as `p`, its clinic as `c` and an intake's facts under the name given.
 */
export function patientAgeSql(facts: string): string {
  return `coalesce(
    extract(year from age((now() at time zone c.timezone)::date, p.date_of_birth))::int,
    case when ${facts}->>'age' ~ '^[0-9]{1,3}$' then (${facts}->>'age')::int end
  )`;
}
