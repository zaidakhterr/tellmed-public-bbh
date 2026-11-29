/**
 * A clinic's settings, for its admin: the name, the language reports and summaries are written
 * in, the phone number and the time zone. The slug (the patient address `/c/<slug>`) is read-only.
 */
import { withSql } from "@tellmed/partners/postgres";

/** The zones an admin can pick: a short list of European ones. */
export const clinicTimezones = [
  "Europe/Berlin",
  "Europe/Vienna",
  "Europe/Zurich",
  "Europe/Amsterdam",
  "Europe/Brussels",
  "Europe/Luxembourg",
  "Europe/Paris",
  "Europe/Copenhagen",
  "Europe/Stockholm",
  "Europe/Oslo",
  "Europe/Warsaw",
  "Europe/Prague",
  "Europe/Madrid",
  "Europe/Rome",
  "Europe/Lisbon",
  "Europe/London",
  "Europe/Dublin",
  "Europe/Helsinki",
  "Europe/Athens",
] as const;

/** On the list, and a zone this Node's `Intl` knows (it formats times in it). */
export function isClinicTimezone(zone: string): boolean {
  if (!clinicTimezones.some((each) => each === zone)) return false;

  try {
    new Intl.DateTimeFormat("en", { timeZone: zone }).format(0);

    return true;
  } catch {
    return false;
  }
}

export type ClinicSettings = {
  slug: string;
  name: string;
  language: "de" | "en";
  phone: string | null;
  timezone: string;
};

type SettingsRow = Omit<ClinicSettings, "language"> & { language: string };

function settingsOf(row: SettingsRow): ClinicSettings {
  return { ...row, language: row.language === "en" ? "en" : "de" };
}

export async function clinicSettings(clinicId: string): Promise<ClinicSettings | undefined> {
  const rows = await withSql(
    (sql) => sql<SettingsRow[]>`
      select slug, name, language, phone, timezone from clinics where id = ${clinicId}
    `,
  );

  return rows[0] && settingsOf(rows[0]);
}

export type SettingsChange = Omit<ClinicSettings, "slug">;

export async function saveClinicSettings(
  clinicId: string,
  change: SettingsChange,
): Promise<ClinicSettings | undefined> {
  const rows = await withSql(
    (sql) => sql<SettingsRow[]>`
      update clinics
      set name = ${change.name}, language = ${change.language}, phone = ${change.phone},
          timezone = ${change.timezone}
      where id = ${clinicId}
      returning slug, name, language, phone, timezone
    `,
  );

  return rows[0] && settingsOf(rows[0]);
}
