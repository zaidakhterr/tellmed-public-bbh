/**
 * Slot maths, with no database and no clock: free slots for a doctor from the
 * opening hours minus the booked appointments, in the clinic's time zone. Node
 * has no `Temporal` yet, so zone conversion goes through `Intl`.
 */

/** One row of `doctor_hours`: ISO weekday (Monday 1 … Sunday 7), times as "HH:MM[:SS]". */
export type OpeningHours = { weekday: number; starts: string; ends: string };

export type Busy = { startsAt: Date; endsAt: Date };

export type CalendarDate = { year: number; month: number; day: number };

const minute = 60 * 1000;
const hour = 60 * minute;

/** "08:30" or "08:30:00" as minutes after midnight. */
export function minutesOf(time: string): number {
  const [hours = "0", minutes = "0"] = time.split(":");

  return Number(hours) * 60 + Number(minutes);
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let found = formatters.get(timeZone);

  if (!found) {
    found = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formatters.set(timeZone, found);
  }

  return found;
}

/** The wall clock in `timeZone` at `instant`, read back as if it were UTC (ms). */
function wallClock(instant: number, timeZone: string): number {
  const parts: Record<string, number> = {};

  for (const part of formatter(timeZone).formatToParts(instant)) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }

  return Date.UTC(
    parts.year ?? 1970,
    (parts.month ?? 1) - 1,
    parts.day ?? 1,
    parts.hour ?? 0,
    parts.minute ?? 0,
    parts.second ?? 0,
  );
}

/** The calendar date in `timeZone` at `instant`. */
export function localDate(instant: Date, timeZone: string): CalendarDate {
  const wall = new Date(wallClock(instant.getTime(), timeZone));

  return { year: wall.getUTCFullYear(), month: wall.getUTCMonth() + 1, day: wall.getUTCDate() };
}

/** The instant at which the wall clock in `timeZone` shows `date` plus `minutes`. */
export function zonedInstant(date: CalendarDate, minutes: number, timeZone: string): Date {
  const wall = Date.UTC(date.year, date.month - 1, date.day, 0, minutes);
  // Two passes settle the offset, including on the days the clocks change.
  let guess = wall - (wallClock(wall, timeZone) - wall);

  guess = wall - (wallClock(guess, timeZone) - guess);

  return new Date(guess);
}

/** Whether `instant` shows `date` plus `minutes` on the wall clock in `timeZone`. */
function onWallClock(
  instant: number,
  date: CalendarDate,
  minutes: number,
  timeZone: string,
): boolean {
  return wallClock(instant, timeZone) === Date.UTC(date.year, date.month - 1, date.day, 0, minutes);
}

/** `date` plus `days` calendar days, with its ISO weekday. */
function addDays(date: CalendarDate, days: number): CalendarDate & { weekday: number } {
  const next = new Date(Date.UTC(date.year, date.month - 1, date.day + days));

  return {
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
    weekday: next.getUTCDay() === 0 ? 7 : next.getUTCDay(),
  };
}

export type FreeSlotsInput = {
  hours: readonly OpeningHours[];
  slotMinutes: number;
  busy: readonly Busy[];
  now: Date;
  timeZone: string;
  days?: number;
};

/**
 * Every free slot start, earliest first: from the next full hour after `now`
 * for `days` calendar days in the clinic's zone. Slots sit on a grid from each
 * opening time; one that overlaps an appointment is taken.
 */
export function freeSlots({
  hours,
  slotMinutes,
  busy,
  now,
  timeZone,
  days = 7,
}: FreeSlotsInput): Date[] {
  const from = Math.ceil(now.getTime() / hour) * hour;
  const until = from + days * 24 * hour;
  const length = slotMinutes * minute;
  const today = localDate(now, timeZone);
  const slots: Date[] = [];

  // One extra day, so the window that starts later today still covers 7 full days.
  for (let offset = 0; offset <= days; offset++) {
    const date = addDays(today, offset);

    for (const open of hours) {
      if (open.weekday !== date.weekday) continue;

      const ends = minutesOf(open.ends);

      for (let at = minutesOf(open.starts); at + slotMinutes <= ends; at += slotMinutes) {
        const start = zonedInstant(date, at, timeZone).getTime();

        if (start < from || start >= until) continue;

        // The hour the clocks skip has no slots: a start or end that doesn't exist on the wall
        // clock would land outside the hours (and on another slot's start).
        if (!onWallClock(start, date, at, timeZone)) continue;

        if (!onWallClock(start + length, date, at + slotMinutes, timeZone)) continue;

        const taken = busy.some(
          (b) => start < b.endsAt.getTime() && b.startsAt.getTime() < start + length,
        );

        if (!taken) slots.push(new Date(start));
      }
    }
  }

  return slots.sort((a, b) => a.getTime() - b.getTime());
}

export type DoctorSlot = { doctorId: string; startsAt: Date };

function dayKey(instant: Date, timeZone: string): string {
  const { year, month, day } = localDate(instant, timeZone);

  return `${year}-${month}-${day}`;
}

/**
 * A short offer spread over the coming days and over the doctors: one slot a
 * day (doctors take turns, mornings and afternoons alternate), then more from
 * the earliest days if that gives fewer than `count`.
 */
export function spreadOffer(
  candidates: readonly DoctorSlot[],
  timeZone: string,
  count = 5,
): DoctorSlot[] {
  const sorted = [...candidates].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const byDay = new Map<string, DoctorSlot[]>();
  const doctors: string[] = [];

  for (const slot of sorted) {
    const key = dayKey(slot.startsAt, timeZone);

    byDay.set(key, [...(byDay.get(key) ?? []), slot]);

    if (!doctors.includes(slot.doctorId)) doctors.push(slot.doctorId);
  }

  const picked: DoctorSlot[] = [];

  for (const [index, daySlots] of [...byDay.values()].entries()) {
    if (picked.length >= count) break;

    const doctor = doctors[index % doctors.length];

    const own = daySlots.some((s) => s.doctorId === doctor)
      ? daySlots.filter((s) => s.doctorId === doctor)
      : daySlots;

    // Even days: the earliest slot; odd days: one from the middle of the day.
    const slot = index % 2 === 0 ? own[0] : own[Math.floor(own.length / 2)];

    if (slot) picked.push(slot);
  }

  for (const slot of sorted) {
    if (picked.length >= count) break;

    if (!picked.includes(slot)) picked.push(slot);
  }

  return picked.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}
