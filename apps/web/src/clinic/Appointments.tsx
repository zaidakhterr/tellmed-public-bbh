import type { InferResponseType } from "hono/client";
import { Link } from "react-router";
import { Card, CardContent } from "@/components/ui/card.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { api } from "../api.ts";
import { useLanguage, useStrings } from "../i18n/index.ts";
import { DoctorChips, DoctorDot } from "./DoctorChips.tsx";
import { type DoctorFilter, fromPortal, type Practice, shown, toneOf } from "./doctors.ts";
import { IntakeBadge } from "./IntakeBadge.tsx";
import { refusalOf } from "./poll.ts";
import { strings } from "./strings.ts";
import { dayKey, dayKeyFromNow, longDay, timeOfDay } from "./time.ts";
import { usePoll } from "./usePoll.ts";

type List = InferResponseType<typeof api.clinic.appointments.$get, 200>;

type Appointment = List["appointments"][number];

type Day = { key: string; first: string; appointments: Appointment[] };

/** Appointments in order, grouped by their day in the clinic's time zone. */
function byDay(appointments: Appointment[], timeZone: string): Day[] {
  const days = new Map<string, Day>();

  for (const appointment of appointments) {
    const key = dayKey(appointment.startsAt, timeZone);
    const day = days.get(key) ?? { key, first: appointment.startsAt, appointments: [] };

    day.appointments.push(appointment);
    days.set(key, day);
  }

  return [...days.values()];
}

/** Upcoming appointments as a list, by day; the filter is shared with the calendar. */
export function Appointments({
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

  // New bookings and finished reports show up without a reload (see usePoll).
  const list = usePoll<List>(async () => {
    const response = await api.clinic.appointments.$get();

    return response.status === 200 ? response.json() : refusalOf(response.status);
  }, "upcoming");

  const header = (
    <div className="mb-6 grid gap-4">
      <h1 className="text-xl font-semibold tracking-tight md:text-2xl">{t.upcoming}</h1>
      {onFilter && <DoctorChips doctors={practice.doctors} filter={filter} onFilter={onFilter} />}
    </div>
  );

  if (list === undefined) {
    return (
      <section>
        {header}
        <div className="grid gap-3">
          <Skeleton className="h-28 rounded-lg" />
          <Skeleton className="h-28 rounded-lg" />
        </div>
      </section>
    );
  }

  if (list === "failed") {
    return (
      <section>
        {header}
        <p className="text-destructive">{t.loadFailed}</p>
      </section>
    );
  }

  const { timezone } = list;
  const today = dayKeyFromNow(0, timezone);
  const tomorrow = dayKeyFromNow(1, timezone);
  const appointments = list.appointments.filter((a) => shown(filter, a.doctorId));

  function dayTitle(day: Day): string {
    const date = longDay(day.first, timezone, language);

    if (day.key === today) return `${t.today} · ${date}`;

    if (day.key === tomorrow) return `${t.tomorrow} · ${date}`;

    return date;
  }

  return (
    <section>
      {header}
      {appointments.length === 0 && <p className="text-muted-foreground">{t.none}</p>}
      <div className="grid gap-8">
        {byDay(appointments, timezone).map((day) => (
          <div key={day.key} className="min-w-0">
            <h2 className="mb-3 text-sm font-medium tracking-wide text-muted-foreground uppercase">
              {dayTitle(day)}
            </h2>
            <ul className="grid gap-3 lg:grid-cols-2">
              {day.appointments.map((appointment) => (
                <li key={appointment.id} className="min-w-0">
                  <Link
                    to={`/clinic/appointments/${appointment.id}`}
                    state={fromPortal}
                    data-doctor={appointment.doctorId}
                    className="block rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <Card className="h-full rounded-lg transition-colors duration-(--duration-press) ease-out hover:bg-muted/40">
                      <CardContent className="grid gap-2">
                        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                          <div className="flex min-w-0 items-baseline gap-3">
                            <span className="text-2xl font-semibold tabular-nums">
                              {timeOfDay(appointment.startsAt, timezone, language)}
                            </span>
                            <span className="min-w-0 font-medium wrap-anywhere">
                              {appointment.patientName ?? "–"}
                            </span>
                          </div>
                          <IntakeBadge status={appointment.intakeStatus} />
                        </div>
                        <p className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
                          <DoctorDot tone={toneOf(practice.doctors, appointment.doctorId)} />
                          <span className="min-w-0 break-words">
                            {t.with} {appointment.doctorName}
                          </span>
                        </p>
                        <p className="line-clamp-3 text-sm break-words">
                          {appointment.summary ?? t.noSummary}
                        </p>
                      </CardContent>
                    </Card>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
