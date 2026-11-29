import { Loading03Icon } from "@hugeicons/core-free-icons";
import type { InferResponseType } from "hono/client";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/Icon.tsx";
import { Button } from "@/components/ui/button.tsx";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { api, failure } from "../api.ts";
import { defineStrings, useLanguage, useStrings } from "../i18n/index.ts";

/** What the card reports once the patient has picked and booked a slot. */
export type BookedSlot = {
  appointmentId: string;
  /** ISO 8601, with offset. */
  startsAt: string;
};

export type SlotCardProps = {
  intakeId: string;
  onBooked: (booked: BookedSlot) => void;
};

const strings = defineStrings({
  en: {
    label: "Appointment times",
    pick: "Pick a time that suits you.",
    none: "No free times found. The clinic will call you.",
    nearest: "Nothing free for that wish; these are the nearest times.",
    morning: "Morning",
    afternoon: "Afternoon",
    anyTime: "Any time",
    more: "More times",
    taken: "That time was just taken. Here are the times that are still free.",
    failed: "The times could not be loaded.",
    retry: "Try again",
    booked: "Your appointment is booked",
    with: "with",
  },
  de: {
    label: "Terminvorschläge",
    pick: "Wählen Sie einen Termin, der Ihnen passt.",
    none: "Kein freier Termin gefunden. Die Praxis ruft Sie an.",
    nearest: "Dafür ist nichts frei; das sind die nächstliegenden Termine.",
    morning: "Vormittags",
    afternoon: "Nachmittags",
    anyTime: "Egal wann",
    more: "Weitere Termine",
    taken: "Dieser Termin wurde gerade vergeben. Diese Termine sind noch frei.",
    failed: "Die Termine konnten nicht geladen werden.",
    retry: "Erneut versuchen",
    booked: "Ihr Termin ist gebucht",
    with: "bei",
  },
});

type Slot = { doctorId: string; doctorName: string; startsAt: string };

type Offer = InferResponseType<typeof api.booking.slots.$get, 200>;

type Change = "morning" | "afternoon" | "any" | "more";

type View =
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "offer"; offer: Offer; note?: string; busy?: Slot | "change" }
  | { kind: "booked"; slot: Slot; timeZone: string; clinicName: string };

/**
 * A slot's day, doctor and time. With a long name or large text the time moves under the name
 * instead of being cut off. `busy`: this slot is being booked, so a spinner sits by its time
 * (only once the wait is long enough to notice).
 */
function SlotTime({
  slot,
  timeZone,
  busy = false,
}: {
  slot: Slot;
  timeZone: string;
  busy?: boolean;
}) {
  const { language } = useLanguage();
  const at = new Date(slot.startsAt);

  const day = new Intl.DateTimeFormat(language, {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(at);

  const time = new Intl.DateTimeFormat(language, {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(at);

  return (
    <span className="flex w-full min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-left whitespace-normal">
      {/* The name takes the room the time leaves and wraps inside it; only when that room is
          under 8rem (very large text) does the time move to its own line. */}
      <span className="min-w-[min(8rem,100%)] flex-1 basis-0 [overflow-wrap:anywhere]">
        <span className="block font-medium">{day}</span>
        <span className="block text-sm text-muted-foreground">{slot.doctorName}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2 text-xl font-semibold tabular-nums">
        {busy && (
          <span className="late">
            <Icon icon={Loading03Icon} className="size-4 animate-spin" />
          </span>
        )}
        {time}
      </span>
    </span>
  );
}

async function loadOffer(intakeId: string): Promise<Offer> {
  const response = await api.booking.slots.$get({ query: { intake: intakeId } });

  if (!response.ok) throw await failure(response);

  return response.json();
}

async function changeOffer(intakeId: string, change: Change): Promise<Offer> {
  const response = await api.booking.preference.$post({ json: { intakeId, change } });

  if (!response.ok) throw await failure(response);

  return response.json();
}

/** Which hours chip is on: the stored preference is morning, afternoon, or neither. */
function hoursChip(offer: Offer): "morning" | "afternoon" | undefined {
  const { earliestHour, latestHour } = offer.preference;

  if (latestHour === 12 && earliestHour === undefined) return "morning";

  return earliestHour === 12 && latestHour === undefined ? "afternoon" : undefined;
}

function Booked({ view }: { view: Extract<View, { kind: "booked" }> }) {
  const t = useStrings(strings);

  return (
    <Card className="border-primary/60" data-booked>
      <CardHeader>
        <CardTitle>{t.booked}</CardTitle>
        <CardDescription data-testid="booked-clinic">{view.clinicName}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="rounded-md bg-secondary px-5 py-3.5">
          <SlotTime slot={view.slot} timeZone={view.timeZone} />
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * The slots offered for this intake, as big buttons in the clinic's time zone,
 * with chips for the time of day and "More times". Picking one books it; if
 * someone else was faster, the slots reload. An intake that is booked already
 * shows its appointment. The screen remounts the card (a new `key`) to make it
 * load again after the patient asked for other times by voice.
 */
export function SlotCard({ intakeId, onBooked }: SlotCardProps) {
  const t = useStrings(strings);
  const [view, setView] = useState<View>({ kind: "loading" });

  const show = useCallback((offer: Offer, note?: string): View => {
    const booked = offer.booked;

    if (booked)
      return {
        kind: "booked",
        slot: booked,
        timeZone: offer.timeZone,
        clinicName: offer.clinicName,
      };

    return { kind: "offer", offer, note };
  }, []);

  const reload = useCallback(
    async (note?: string) => {
      try {
        setView(show(await loadOffer(intakeId), note));
      } catch {
        setView({ kind: "failed" });
      }
    },
    [intakeId, show],
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  async function change(offer: Offer, to: Change) {
    setView({ kind: "offer", offer, busy: "change" });

    try {
      setView(show(await changeOffer(intakeId, to)));
    } catch {
      setView({ kind: "failed" });
    }
  }

  async function book(offer: Offer, slot: Slot) {
    setView({ kind: "offer", offer, busy: slot });

    try {
      const response = await api.booking.book.$post({
        json: { intakeId, doctorId: slot.doctorId, startsAt: slot.startsAt },
      });

      if (response.status === 409) return reload(t.taken);

      if (!response.ok) return setView({ kind: "failed" });

      const booked = await response.json();

      setView({ kind: "booked", slot, timeZone: offer.timeZone, clinicName: booked.clinicName });
      onBooked({ appointmentId: booked.appointmentId, startsAt: booked.startsAt });
    } catch {
      // A dropped connection or a broken answer: the retry view, never stuck buttons.
      setView({ kind: "failed" });
    }
  }

  if (view.kind === "booked") {
    return (
      <div data-intake={intakeId} data-booked>
        <Booked view={view} />
      </div>
    );
  }

  const chip = view.kind === "offer" ? hoursChip(view.offer) : undefined;
  const busy = view.kind === "offer" && view.busy !== undefined;

  const note = view.kind === "offer" && (view.note ?? (view.offer.matched ? undefined : t.nearest));

  return (
    <Card data-intake={intakeId}>
      <CardHeader>
        <CardTitle>{t.label}</CardTitle>
        <CardDescription>{note || t.pick}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2">
        {view.kind === "loading" && (
          // The outline of what is coming (the chips, five times, "More times"), so the card
          // keeps its height when the times arrive.
          <>
            <div className="flex gap-2">
              <Skeleton className="h-11 w-28 rounded-full" />
              <Skeleton className="h-11 w-32 rounded-full" />
            </div>
            {[0, 1, 2, 3, 4].map((n) => (
              <Skeleton key={n} className="h-16 rounded-lg" />
            ))}
            <div className="h-11" />
          </>
        )}
        {view.kind === "failed" && (
          <>
            <p className="text-sm text-muted-foreground">{t.failed}</p>
            <Button variant="outline" onClick={() => void reload()}>
              {t.retry}
            </Button>
          </>
        )}
        {view.kind === "offer" && (
          <div className="flex flex-wrap gap-2" data-testid="slot-chips">
            {(["morning", "afternoon"] as const).map((name) => (
              <Button
                key={name}
                variant={chip === name ? "default" : "outline"}
                className="h-11 px-4"
                aria-pressed={chip === name}
                disabled={busy}
                onClick={() => void change(view.offer, chip === name ? "any" : name)}
              >
                {t[name]}
              </Button>
            ))}
            {chip === undefined && Object.keys(view.offer.preference).length > 0 && (
              <Button
                variant="outline"
                className="h-11 px-4"
                disabled={busy}
                onClick={() => void change(view.offer, "any")}
              >
                {t.anyTime}
              </Button>
            )}
          </div>
        )}
        {view.kind === "offer" && view.offer.slots.length === 0 && (
          <p className="text-sm text-muted-foreground">{t.none}</p>
        )}
        {view.kind === "offer" &&
          view.offer.slots.map((slot) => (
            <Button
              key={`${slot.doctorId}-${slot.startsAt}`}
              data-starts-at={slot.startsAt}
              variant="outline"
              // The time being booked stays clear while the others step back.
              className="h-auto min-h-14 justify-start rounded-lg px-5 py-3 aria-busy:disabled:border-primary aria-busy:disabled:opacity-100"
              disabled={busy}
              aria-busy={view.busy === slot}
              onClick={() => void book(view.offer, slot)}
            >
              <SlotTime slot={slot} timeZone={view.offer.timeZone} busy={view.busy === slot} />
            </Button>
          ))}
        {view.kind === "offer" && view.offer.slots.length > 0 && (
          <Button
            variant="ghost"
            className="h-11"
            disabled={busy}
            data-testid="more-times"
            onClick={() => void change(view.offer, "more")}
          >
            {t.more}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
