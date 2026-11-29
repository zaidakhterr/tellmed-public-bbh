/** Dates in the clinic's own time zone, whatever the browser's is. */
import type { Language } from "../i18n/index.ts";

const locales: Record<Language, string> = { en: "en-GB", de: "de-DE" };

/** `YYYY-MM-DD` of the moment in the time zone, for grouping by day. */
export function dayKey(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(iso));
}

export function timeOfDay(iso: string, timeZone: string, language: Language): string {
  return new Intl.DateTimeFormat(locales[language], {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function longDay(iso: string, timeZone: string, language: Language): string {
  return new Intl.DateTimeFormat(locales[language], {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(iso));
}

/** The day key of today plus `days`, in the time zone. */
export function dayKeyFromNow(days: number, timeZone: string): string {
  return dayKey(new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString(), timeZone);
}
