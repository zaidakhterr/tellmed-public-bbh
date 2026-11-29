/**
 * The patient's wishes for the appointment time ("after 2", "not Monday",
 * "next week", "later"), stored with the intake. Pure: the filter, the
 * nearest times when nothing fits, and the line that says what is shown.
 */
import { z } from "zod";
import { type CalendarDate, type DoctorSlot, localDate, spreadOffer } from "./slots.ts";

const hourOfDay = z.number().int().min(0).max(24);

/** Read leniently from `intakes.slot_preference`: a broken field is dropped. */
export const preferenceSchema = z
  .object({
    /** Slots starting at or after this local hour. */
    earliestHour: hourOfDay.optional().catch(undefined),
    /** Slots starting before this local hour. */
    latestHour: hourOfDay.optional().catch(undefined),
    /** ISO weekdays to leave out (Monday 1 … Sunday 7). */
    skipWeekdays: z.array(z.number().int().min(1).max(7)).optional().catch(undefined),
    /** The first local date, "YYYY-MM-DD". */
    fromDate: z.iso.date().optional().catch(undefined),
    /** Only slots after this instant: "the next ones after those shown". */
    after: z.iso.datetime({ offset: true }).optional().catch(undefined),
  })
  .catch({});

export type Preference = z.infer<typeof preferenceSchema>;

export type Offer = { slots: DoctorSlot[]; matched: boolean };

function isoWeekday(date: CalendarDate): number {
  const day = new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();

  return day === 0 ? 7 : day;
}

function dateText(date: CalendarDate): string {
  const pad = (n: number) => String(n).padStart(2, "0");

  return `${date.year}-${pad(date.month)}-${pad(date.day)}`;
}

/** The local hour of day and minute, as minutes after midnight. */
function minutesOfDay(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    hour: "numeric",
    minute: "numeric",
  }).formatToParts(instant);

  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);

  return hour * 60 + minute;
}

/** How far a slot's time of day is from the wished hours, in minutes (0 inside them). */
function hourDistance(slot: DoctorSlot, preference: Preference, timeZone: string): number {
  const at = minutesOfDay(slot.startsAt, timeZone);
  const earliest = (preference.earliestHour ?? 0) * 60;
  const latest = (preference.latestHour ?? 24) * 60;

  if (at < earliest) return earliest - at;

  return at >= latest ? at - latest + 1 : 0;
}

/** The day rules: weekdays to skip, the first date, after the times shown. */
function fitsDays(slot: DoctorSlot, preference: Preference, timeZone: string): boolean {
  const date = localDate(slot.startsAt, timeZone);

  if (preference.skipWeekdays?.includes(isoWeekday(date))) return false;

  if (preference.fromDate && dateText(date) < preference.fromDate) return false;

  return !preference.after || slot.startsAt.getTime() > new Date(preference.after).getTime();
}

/**
 * The offer for a preference: the matching slots, spread out. When none
 * match, the nearest: the day rules kept and the closest times of day, or,
 * failing that, the plain offer.
 */
export function offerFor(
  candidates: readonly DoctorSlot[],
  preference: Preference,
  timeZone: string,
  count = 5,
): Offer {
  const days = candidates.filter((slot) => fitsDays(slot, preference, timeZone));
  const exact = days.filter((slot) => hourDistance(slot, preference, timeZone) === 0);

  if (exact.length > 0) return { slots: spreadOffer(exact, timeZone, count), matched: true };

  if (days.length === 0) return { slots: spreadOffer(candidates, timeZone, count), matched: false };

  const distances = days.map((slot) => hourDistance(slot, preference, timeZone));
  const best = Math.min(...distances);
  // Within an hour of the closest time of day, so a day's nearest slots all count.
  const near = days.filter((_, index) => (distances[index] ?? best) <= best + 60);

  return { slots: spreadOffer(near, timeZone, count), matched: false };
}

export type Language = "en" | "de";

function hourText(hour: number, language: Language): string {
  if (language === "de") return `${hour} Uhr`;

  if (hour === 12) return "12 noon";

  if (hour === 0 || hour === 24) return "midnight";

  return hour < 12 ? `${hour} a.m.` : `${hour - 12} p.m.`;
}

function weekdayName(weekday: number, language: Language): string {
  // 2024-01-01 was a Monday.
  const date = new Date(Date.UTC(2024, 0, weekday));

  return new Intl.DateTimeFormat(language, { weekday: "long", timeZone: "UTC" }).format(date);
}

function joined(items: readonly string[], language: Language, word: "and" | "or"): string {
  const glue = { en: { and: " and ", or: " or " }, de: { and: " und ", or: " oder " } };

  if (items.length < 2) return items.join("");

  return `${items.slice(0, -1).join(", ")}${glue[language][word]}${items.at(-1)}`;
}

/** The preference in words, for example "after 2 p.m., not on Monday". Empty when there is none. */
export function describe(preference: Preference, language: Language): string {
  const de = language === "de";
  const parts: string[] = [];
  const { earliestHour, latestHour } = preference;

  if (earliestHour !== undefined && latestHour !== undefined) {
    parts.push(
      de
        ? `zwischen ${hourText(earliestHour, language)} und ${hourText(latestHour, language)}`
        : `between ${hourText(earliestHour, language)} and ${hourText(latestHour, language)}`,
    );
  } else if (earliestHour !== undefined) {
    parts.push(
      de ? `ab ${hourText(earliestHour, language)}` : `after ${hourText(earliestHour, language)}`,
    );
  } else if (latestHour !== undefined) {
    parts.push(
      de ? `vor ${hourText(latestHour, language)}` : `before ${hourText(latestHour, language)}`,
    );
  }

  if (preference.skipWeekdays?.length) {
    const names = preference.skipWeekdays.map((day) => weekdayName(day, language));

    parts.push(`${de ? "nicht am" : "not on"} ${joined(names, language, "or")}`);
  }

  if (preference.fromDate) {
    const date = new Date(`${preference.fromDate}T12:00:00Z`);

    const text = new Intl.DateTimeFormat(language, {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: "UTC",
    }).format(date);

    parts.push(`${de ? "ab" : "from"} ${text}`);
  }

  if (preference.after) parts.push(de ? "nach den bisher gezeigten" : "after the ones I showed");

  return joined(parts, language, "and");
}

/** What the agent says about the card it now shows: what it found, or the nearest times. */
export function offerLine(
  preference: Preference,
  found: { matched: boolean; count: number },
  language: Language,
): string {
  const wish = describe(preference, language);

  if (found.count === 0) {
    return language === "de"
      ? "Ich habe leider keinen freien Termin gefunden. Die Praxis meldet sich bei Ihnen."
      : "I'm sorry, I couldn't find any free time. The practice will contact you.";
  }

  if (!wish) {
    return language === "de"
      ? "Hier sind die nächsten freien Termine."
      : "Here are the next free times.";
  }

  // "after 2 p.m." already ends the sentence.
  const end = wish.endsWith(".") ? "" : ".";

  if (found.matched)
    return language === "de" ? `Hier sind Termine ${wish}.` : `Here are times ${wish}${end}`;

  return language === "de"
    ? `Ich habe keinen freien Termin ${wish} gefunden. Hier sind die nächstliegenden.`
    : `I couldn't find a free time ${wish}${end} Here are the nearest ones.`;
}

export type CardChange = "morning" | "afternoon" | "any" | "more";

/** The preference after one of the card's controls; "more" goes past the last slot shown. */
export function withChange(
  preference: Preference,
  change: CardChange,
  lastShown?: string,
): Preference {
  const days = {
    skipWeekdays: preference.skipWeekdays,
    fromDate: preference.fromDate,
  };

  if (change === "morning") return { ...days, latestHour: 12 };

  if (change === "afternoon") return { ...days, earliestHour: 12 };

  if (change === "any") return {};

  return { ...preference, after: lastShown ?? preference.after };
}
