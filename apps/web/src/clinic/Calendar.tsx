import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import type { InferResponseType } from "hono/client";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Icon } from "@/components/Icon.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { api } from "../api.ts";
import { type Language, useLanguage, useStrings } from "../i18n/index.ts";
import { DoctorChips } from "./DoctorChips.tsx";
import { type DoctorFilter, fromPortal, type Practice, shown, toneOf } from "./doctors.ts";
import { strings } from "./strings.ts";
import { usePoll } from "./usePoll.ts";
import { useWide } from "./useWide.ts";
import {
  addDays,
  type DayHours,
  lanes,
  minutesOf,
  mondayOf,
  type Placed,
  type Span,
  visibleSpan,
  weekDays,
  weekdayOf,
  zoned,
} from "./week.ts";

type Week = InferResponseType<typeof api.clinic.calendar.$get, 200>;

type Appointment = Week["appointments"][number];

type Block = Span & { appointment: Appointment; day: string };

/**
 * Five minutes a row. In the week, 9 px each at the usual text size: a 20-minute appointment is
 * 36 px tall, an hour 108 px. In the one-day view, the one a phone gets, 12 px: a 20-minute
 * block is then 44 px tall with its gap, a finger's width. In rem, so a block grows with the
 * text it holds.
 */
const stepMinutes = 5;
const weekRowRem = 0.5625;
const dayRowRem = 0.75;

/**
 * The narrowest a block gets, wide enough for its time. A day with more appointments at once than
 * its column has room for takes this much per lane, and the grid scrolls sideways inside its card.
 */
const laneRem = 2.75;

/** The whole week needs about 90 px a day beside the sidebar; narrower screens show one day. */
const weekQuery = "(min-width: 1024px)";

const locales: Record<Language, string> = { en: "en-GB", de: "de-DE" };

/** A day key's name, e.g. "Mon" and "23"; keys are dates, so they are formatted in UTC. */
function dayName(day: string, language: Language, weekday: "short" | "long") {
  const date = new Date(`${day}T12:00:00Z`);

  return {
    weekday: new Intl.DateTimeFormat(locales[language], { weekday, timeZone: "UTC" }).format(date),
    date: new Intl.DateTimeFormat(locales[language], { day: "numeric", timeZone: "UTC" }).format(
      date,
    ),
  };
}

function weekTitle(monday: string, language: Language): string {
  const format = new Intl.DateTimeFormat(locales[language], {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  return format.formatRange(
    new Date(`${monday}T12:00:00Z`),
    new Date(`${addDays(monday, 6)}T12:00:00Z`),
  );
}

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/**
 * The home view: a week of appointments, days as columns and the opening hours as rows, in the
 * clinic's zone. On a phone one day at a time. Each block opens the appointment.
 */
export function Calendar({
  practice,
  filter,
  onFilter,
}: {
  practice: Practice;
  filter: DoctorFilter;
  /** Absent for a doctor's account: the server sends only their own, and no chips show. */
  onFilter?: (filter: DoctorFilter) => void;
}) {
  const t = useStrings(strings);
  const { language } = useLanguage();
  const wide = useWide(weekQuery);
  const { timezone, doctors } = practice;
  const today = zoned(new Date().toISOString(), timezone).day;
  const [params, setParams] = useSearchParams();
  const asked = params.get("week");
  const monday = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? mondayOf(asked) : mondayOf(today);
  const days = weekDays(monday);
  const [picked, setPicked] = useState<string | undefined>();
  const selected = picked && days.includes(picked) ? picked : days.includes(today) ? today : monday;

  const week = usePoll<Week>(async () => {
    const response = await api.clinic.calendar.$get({ query: { from: monday, days: "7" } });

    return response.status === 200 ? response.json() : "failed";
  }, monday);

  // The opening hours the grid last showed, for the moment another week is loading.
  const lastHours = useRef<Week["hours"] | undefined>(undefined);

  useEffect(() => {
    if (week !== undefined && week !== "failed") lastHours.current = week.hours;
  }, [week]);

  function goToWeek(next: string) {
    setPicked(undefined);
    setParams(next === mondayOf(today) ? {} : { week: next });
  }

  const toolbar = (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight md:text-2xl" data-testid="week-title">
          {weekTitle(monday, language)}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            className="rounded-full max-md:size-11"
            aria-label={t.previousWeek}
            onClick={() => goToWeek(addDays(monday, -7))}
          >
            <Icon icon={ArrowLeft01Icon} />
          </Button>
          <Button
            variant="outline"
            className="rounded-full px-4 max-md:h-11"
            disabled={monday === mondayOf(today)}
            onClick={() => goToWeek(mondayOf(today))}
          >
            {t.thisWeek}
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="rounded-full max-md:size-11"
            aria-label={t.nextWeek}
            onClick={() => goToWeek(addDays(monday, 7))}
          >
            <Icon icon={ArrowRight01Icon} />
          </Button>
        </div>
      </div>
      {onFilter && <DoctorChips doctors={doctors} filter={filter} onFilter={onFilter} />}
      {!wide && (
        <div role="group" aria-label={t.days} className="grid grid-cols-7 gap-1">
          {days.map((day) => {
            const name = dayName(day, language, "short");

            return (
              <button
                key={day}
                type="button"
                aria-pressed={day === selected}
                data-day={day}
                onClick={() => setPicked(day)}
                className={`grid min-h-11 justify-items-center gap-0.5 rounded-full py-1.5 text-xs touch-manipulation select-none transition-transform duration-(--duration-press) ease-out active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                  day === selected
                    ? "bg-primary text-primary-foreground"
                    : day === today
                      ? "bg-secondary text-secondary-foreground"
                      : "text-muted-foreground hover:bg-muted"
                }`}
              >
                <span>{name.weekday}</span>
                <span className="text-sm font-semibold tabular-nums">{name.date}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  if (week === "failed") {
    return (
      <section className="grid gap-6">
        {toolbar}
        <p className="text-destructive">{t.loadFailed}</p>
      </section>
    );
  }

  // While another week loads, the grid stays with the hours it had and no appointments, so the
  // page keeps its height; the skeleton is only for the first load.
  const hours = week?.hours ?? lastHours.current;

  if (hours === undefined) {
    return (
      <section className="grid gap-6">
        {toolbar}
        <Skeleton className="h-[32rem] rounded-2xl" />
      </section>
    );
  }

  const shownDays = wide ? days : [selected];

  const blocks: Block[] = (week?.appointments ?? [])
    .filter((appointment) => shown(filter, appointment.doctorId))
    .map((appointment) => {
      const start = zoned(appointment.startsAt, timezone);
      const end = zoned(appointment.endsAt, timezone);

      return {
        appointment,
        day: start.day,
        start: start.minutes,
        // An appointment that runs past midnight ends at the bottom of its day.
        end: end.day === start.day ? Math.max(end.minutes, start.minutes + stepMinutes) : 24 * 60,
      };
    })
    .filter((block) => shownDays.includes(block.day));

  const span = visibleSpan(shownDays, hours, blocks);
  const rows = (span.end - span.start) / stepMinutes;

  const row = (minutes: number) =>
    Math.min(rows + 1, Math.max(1, (minutes - span.start) / stepMinutes + 1));

  const hourMarks = Array.from(
    { length: (span.end - span.start) / 60 },
    (_, index) => span.start + index * 60,
  );

  const now = zoned(new Date().toISOString(), timezone).minutes;
  const rowRem = wide ? weekRowRem : dayRowRem;
  const gridRows: CSSProperties = { gridTemplateRows: `repeat(${rows}, ${rowRem}rem)` };

  const columns = shownDays.map((day) => {
    const placed = lanes(blocks.filter((block) => block.day === day));

    return { day, placed, lanes: Math.max(1, ...placed.map((each) => each.lanes)) };
  });

  // Every day shares the width equally; a day with many appointments at once keeps room for
  // each of them, and the grid then scrolls sideways.
  const gridColumns = `3.5rem ${columns
    .map((column) => `minmax(${column.lanes * laneRem}rem, 1fr)`)
    .join(" ")}`;

  return (
    <section className="grid gap-6" aria-label={t.calendar} aria-busy={week === undefined}>
      {toolbar}
      <div className="relative overflow-hidden rounded-2xl border bg-card shadow-xs">
        {/* Over the grid, not above it: the grid stays where it is when the first appointment
            comes in or the filter changes. */}
        {week !== undefined && blocks.length === 0 && (
          <p
            className="pointer-events-none absolute inset-x-0 top-20 z-20 mx-auto w-fit max-w-[calc(100%-2rem)] rounded-full border bg-card px-4 py-1.5 text-center text-sm text-muted-foreground"
            data-testid="calendar-empty"
          >
            {wide ? t.noneThisWeek : t.noneThisDay}
          </p>
        )}
        <div className="overflow-x-auto overscroll-x-contain">
          <div className="grid" style={{ gridTemplateColumns: gridColumns }}>
            {/* Day headers */}
            <div className="sticky left-0 z-30 border-b bg-card" />
            {shownDays.map((day) => {
              const name = dayName(day, language, wide ? "short" : "long");

              return (
                <div
                  key={day}
                  className="flex flex-wrap items-center justify-center gap-x-2 border-b border-l px-1 py-3 text-sm"
                  data-today={day === today ? "true" : undefined}
                >
                  <span
                    className={day === today ? "font-medium text-primary" : "text-muted-foreground"}
                  >
                    {name.weekday}
                  </span>
                  <span
                    className={`grid size-8 place-items-center rounded-full font-semibold tabular-nums ${
                      day === today ? "bg-primary text-primary-foreground" : ""
                    }`}
                  >
                    {name.date}
                  </span>
                  {day === today && <span className="sr-only">{t.today}</span>}
                </div>
              );
            })}

            {/* Hour labels: they stay in place when a full day scrolls sideways. */}
            <div className="sticky left-0 z-30 grid bg-card" style={gridRows}>
              {hourMarks.map((mark) => (
                <div
                  key={mark}
                  className="pr-2 text-right text-xs text-muted-foreground tabular-nums"
                  style={{ gridRow: `${row(mark)} / span ${60 / stepMinutes}` }}
                >
                  {/* The first label sits below its line, the others centred on theirs. */}
                  <span className={`relative ${mark === span.start ? "top-0.5" : "-top-2"}`}>
                    {clock(mark)}
                  </span>
                </div>
              ))}
            </div>

            {columns.map((column) => (
              <DayColumn
                key={column.day}
                day={column.day}
                isToday={column.day === today}
                now={now}
                placed={column.placed}
                hours={hours}
                span={span}
                row={row}
                hourMarks={hourMarks}
                gridRows={gridRows}
                rowRem={rowRem}
                practice={practice}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function DayColumn({
  day,
  isToday,
  now,
  placed,
  hours,
  span,
  row,
  hourMarks,
  gridRows,
  rowRem,
  practice,
}: {
  day: string;
  isToday: boolean;
  now: number;
  placed: Placed<Block>[];
  hours: DayHours[];
  span: Span;
  row: (minutes: number) => number;
  hourMarks: number[];
  gridRows: CSSProperties;
  rowRem: number;
  practice: Practice;
}) {
  const t = useStrings(strings);
  const { language } = useLanguage();
  const open = hours.find((h) => h.weekday === weekdayOf(day));
  const opens = open ? minutesOf(open.starts) : span.end;
  const closes = open ? minutesOf(open.ends) : span.end;

  const timeFormat = new Intl.DateTimeFormat(locales[language], {
    timeZone: practice.timezone,
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div
      className={`relative grid border-l ${isToday ? "bg-secondary/40" : ""}`}
      style={{ ...gridRows, gridTemplateColumns: "minmax(0, 1fr)" }}
      data-day={day}
      data-testid="calendar-day"
    >
      {hourMarks.map((mark) => (
        <div
          key={mark}
          className="border-t border-border/70 first:border-t-0"
          style={{ gridRow: `${row(mark)} / span ${60 / stepMinutes}`, gridColumn: "1" }}
        />
      ))}
      {opens > span.start && (
        <div
          className="bg-muted"
          style={{ gridRow: `1 / ${row(opens)}`, gridColumn: "1" }}
          title={t.closed}
        />
      )}
      {closes < span.end && (
        <div
          className="bg-muted"
          style={{ gridRow: `${row(closes)} / -1`, gridColumn: "1" }}
          title={t.closed}
        />
      )}

      {placed.map(({ item, lane, lanes: share }) => {
        const { appointment } = item;
        const tone = toneOf(practice.doctors, appointment.doctorId);
        const time = timeFormat.format(new Date(appointment.startsAt));
        const patient = appointment.patientName ?? "–";
        // Under half an hour there is room for two lines only.
        const compact = item.end - item.start < 30;

        return (
          <Link
            key={appointment.id}
            to={`/clinic/appointments/${appointment.id}`}
            // The appointment's Back then returns here, to this week.
            state={fromPortal}
            data-appointment={appointment.id}
            data-doctor={appointment.doctorId}
            aria-label={`${time} ${patient}, ${appointment.doctorName}`}
            title={`${time} ${patient}, ${appointment.doctorName}`}
            // The block is a container: what it shows follows its own width, so a block that
            // shares its time with others shows its time over the name, and the narrowest only
            // its time (the label and the tooltip keep the rest).
            className="@container z-10 my-0.5 flex min-w-0 flex-col justify-center overflow-hidden rounded-md border text-xs leading-tight touch-manipulation select-none transition-transform duration-(--duration-press) ease-out active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 hover:brightness-95 focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            style={{
              gridRow: `${row(item.start)} / ${row(item.end)}`,
              // Overlapping blocks share the column side by side.
              gridColumn: "1",
              marginLeft: `calc(${(lane / share) * 100}% + 2px)`,
              width: `calc(${100 / share}% - 4px)`,
              // The doctor's colour fills the block; a faint outline of the same hue keeps
              // neighbouring blocks apart.
              backgroundColor: tone.soft,
              borderColor: `color-mix(in oklch, ${tone.edge} ${tone.second ? 80 : 45}%, transparent)`,
              borderStyle: tone.second ? "dashed" : "solid",
            }}
          >
            <span className="truncate px-2 font-medium @max-[5.5rem]:px-0.5 @max-[5.5rem]:text-center @max-[5.5rem]:text-[0.6875rem]">
              <span className="tabular-nums">{time}</span>{" "}
              <span className="@max-[5.5rem]:block @max-[5.5rem]:truncate @max-[5.5rem]:font-normal @max-[3.75rem]:hidden">
                {patient}
              </span>
            </span>
            {!compact && (
              <span className="truncate px-2 text-[0.6875rem] text-muted-foreground @max-[5.5rem]:hidden">
                {appointment.doctorName}
              </span>
            )}
          </Link>
        );
      })}

      {isToday && now > span.start && now < span.end && (
        <div
          className="pointer-events-none absolute inset-x-0 z-20 h-0.5 bg-primary"
          style={{ top: `${((now - span.start) / stepMinutes) * rowRem}rem` }}
          aria-label={t.now}
          role="img"
        >
          <span className="absolute -top-1 -left-1 size-2.5 rounded-full bg-primary" />
        </div>
      )}
    </div>
  );
}
