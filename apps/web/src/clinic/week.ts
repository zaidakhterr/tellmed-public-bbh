/**
 * The week calendar's maths, pure so it can be tested: days as `YYYY-MM-DD` keys in the clinic's
 * zone, minutes since that day's midnight, and side-by-side lanes for appointments that overlap.
 */

/** `YYYY-MM-DD` plus `days`. Keys are calendar dates, so UTC arithmetic is exact. */
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);

  date.setUTCDate(date.getUTCDate() + days);

  return date.toISOString().slice(0, 10);
}

/** 1 Monday to 7 Sunday, as the opening hours count them. */
export function weekdayOf(day: string): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay() || 7;
}

/** The Monday on or before the day. */
export function mondayOf(day: string): string {
  return addDays(day, 1 - weekdayOf(day));
}

/** Whether `day` is a real calendar date as `YYYY-MM-DD` (no 31 February, no month 13). */
export function isDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;

  const date = new Date(`${day}T00:00:00Z`);

  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

/** The years `?week=` may name; the week's last day of 9999 would already be in year 10000. */
const firstYear = 1970;
const lastYear = 2100;

/**
 * The Monday of the week `?week=` asks for; anything that is not a real date from 1970 to 2100 is
 * this week.
 */
export function askedMonday(asked: string | null, today: string): string {
  if (asked === null || !isDay(asked)) return mondayOf(today);

  const year = Number(asked.slice(0, 4));

  return year >= firstYear && year <= lastYear ? mondayOf(asked) : mondayOf(today);
}

export function weekDays(monday: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

const zoneParts = new Map<string, Intl.DateTimeFormat>();

function partsIn(timeZone: string): Intl.DateTimeFormat {
  const known = zoneParts.get(timeZone);

  if (known) return known;

  const format = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

  zoneParts.set(timeZone, format);

  return format;
}

export type ZonedTime = { day: string; minutes: number };

/** The instant's day and minutes since midnight in the time zone. */
export function zoned(iso: string, timeZone: string): ZonedTime {
  const parts = Object.fromEntries(
    partsIn(timeZone)
      .formatToParts(new Date(iso))
      .map((part) => [part.type, part.value]),
  );

  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

export type DayHours = { weekday: number; starts: string; ends: string };

export type Span = { start: number; end: number };

/**
 * The rows the grid shows, in minutes, whole hours: the opening hours of the shown days, widened
 * to any appointment outside them. Eight to six when there is nothing to go by.
 */
export function visibleSpan(days: string[], hours: DayHours[], appointments: Span[]): Span {
  const weekdays = new Set(days.map(weekdayOf));
  const open = hours.filter((h) => weekdays.has(h.weekday));
  const starts = [...open.map((h) => minutesOf(h.starts)), ...appointments.map((a) => a.start)];
  const ends = [...open.map((h) => minutesOf(h.ends)), ...appointments.map((a) => a.end)];

  if (starts.length === 0) return { start: 8 * 60, end: 18 * 60 };

  return {
    start: Math.floor(Math.min(...starts) / 60) * 60,
    end: Math.min(24 * 60, Math.ceil(Math.max(...ends) / 60) * 60),
  };
}

export type Placed<T> = { item: T; lane: number; lanes: number };

/**
 * Puts overlapping blocks side by side: each takes the first lane free at its start, and every
 * block in a group that overlaps (directly or through others) shares that group's lane count.
 */
export function lanes<T extends Span>(items: T[]): Placed<T>[] {
  const sorted = [...items].sort((a, b) => a.start - b.start || a.end - b.end);
  const placed: Placed<T>[] = [];
  let group: Placed<T>[] = [];
  let laneEnds: number[] = [];
  let groupEnd = Number.NEGATIVE_INFINITY;

  const closeGroup = () => {
    for (const each of group) each.lanes = laneEnds.length;
    group = [];
    laneEnds = [];
  };

  for (const item of sorted) {
    if (item.start >= groupEnd) closeGroup();

    let lane = laneEnds.findIndex((end) => end <= item.start);

    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = item.end;
    groupEnd = Math.max(item.start >= groupEnd ? item.end : groupEnd, item.end);

    const each = { item, lane, lanes: 1 };

    group.push(each);
    placed.push(each);
  }

  closeGroup();

  return placed;
}
