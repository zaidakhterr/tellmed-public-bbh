import { useStrings } from "../i18n/index.ts";
import { allDoctors, type ClinicDoctor, type DoctorFilter, type Tone, toneOf } from "./doctors.ts";
import { strings } from "./strings.ts";

/** The doctor's colour as a dot; a ring for a doctor who shares the colour with an earlier one. */
export function DoctorDot({ tone }: { tone: Tone }) {
  return (
    <span
      aria-hidden="true"
      className="size-2.5 shrink-0 rounded-full border-2"
      style={{ borderColor: tone.edge, backgroundColor: tone.second ? "transparent" : tone.edge }}
    />
  );
}

/** The doctor filter, which is also the calendar's colour key: one pill per doctor. */
export function DoctorChips({
  doctors,
  filter,
  onFilter,
}: {
  doctors: ClinicDoctor[];
  filter: DoctorFilter;
  onFilter: (filter: DoctorFilter) => void;
}) {
  const t = useStrings(strings);

  const chip = (pressed: boolean) =>
    `inline-flex min-h-11 max-w-80 md:min-h-9 shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm touch-manipulation select-none transition-transform duration-(--duration-press) ease-out active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
      pressed
        ? "border-primary bg-secondary font-medium text-secondary-foreground"
        : "border-border bg-card text-foreground hover:bg-muted"
    }`;

  return (
    <div
      role="group"
      aria-label={t.doctors}
      // One row that scrolls sideways until the screen is wide enough to wrap a dozen doctors.
      className="-mx-4 flex gap-2 overflow-x-auto overscroll-x-contain px-4 pb-1 md:-mx-8 md:px-8 lg:mx-0 lg:flex-wrap lg:px-0"
    >
      <button
        type="button"
        className={chip(filter === allDoctors)}
        aria-pressed={filter === allDoctors}
        onClick={() => onFilter(allDoctors)}
      >
        {t.allDoctors}
      </button>
      {doctors.map((doctor) => (
        <button
          key={doctor.id}
          type="button"
          className={chip(filter === doctor.id)}
          aria-pressed={filter === doctor.id}
          data-doctor={doctor.id}
          title={doctor.name}
          onClick={() => onFilter(doctor.id)}
        >
          <DoctorDot tone={toneOf(doctors, doctor.id)} />
          <span className="truncate">{doctor.name}</span>
        </button>
      ))}
    </div>
  );
}
