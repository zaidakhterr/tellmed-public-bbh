import { ArrowLeft01Icon } from "@hugeicons/core-free-icons";
import type { InferResponseType } from "hono/client";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { Icon } from "@/components/Icon.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Card, CardContent } from "@/components/ui/card.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs.tsx";
import { api } from "../api.ts";
import { useLanguage, useStrings } from "../i18n/index.ts";
import { BodyPins } from "../patient/BodyPins.tsx";
import { IntakeBadge } from "./IntakeBadge.tsx";
import { refusalOf } from "./poll.ts";
import { ScrollBox, useScrollEdges } from "./ScrollBox.tsx";
import { useSessionLost } from "./sessionLost.ts";
import { strings } from "./strings.ts";
import { longDay, timeOfDay } from "./time.ts";

type Detail = InferResponseType<(typeof api.clinic.appointments)[":id"]["$get"], 200>;

type Appointment = Detail["appointment"];

type Report = NonNullable<Appointment["report"]>;

/** The report's text fields in the order a doctor reads them. */
const fields = [
  "main_complaint",
  "onset_and_course",
  "character",
  "better_or_worse_with",
  "other_symptoms",
  "history",
  "medications",
  "allergies",
  "red_flags_mentioned",
] as const;

/** "+49… · 34 years · 180 cm · 78 kg": only the parts that exist; the phone stays beside a name. */
function basicsLine(appointment: Appointment, language: string): string {
  const unit = (value: number, name: string, unitDisplay: "long" | "short") =>
    new Intl.NumberFormat(language, { style: "unit", unit: name, unitDisplay }).format(value);

  const parts = [
    appointment.patientName === appointment.phone ? undefined : appointment.phone,
    appointment.age === null ? undefined : unit(appointment.age, "year", "long"),
    appointment.heightCm === null ? undefined : unit(appointment.heightCm, "centimeter", "short"),
    appointment.weightKg === null ? undefined : unit(appointment.weightKg, "kilogram", "short"),
  ];

  return parts.flatMap((part) => (part ? [part] : [])).join(" · ");
}

export function AppointmentView() {
  const { id = "" } = useParams();
  const t = useStrings(strings);
  const { language } = useLanguage();
  const [detail, setDetail] = useState<Detail | "failed" | "missing" | undefined>();
  const [round, setRound] = useState(0);
  const lost = useSessionLost();

  // The report is written a few seconds after booking: ask again until it is there.
  const waiting =
    detail !== undefined &&
    detail !== "failed" &&
    detail !== "missing" &&
    detail.appointment.clinical &&
    !detail.appointment.report &&
    detail.appointment.intakeStatus === "completed";

  useEffect(() => {
    if (!waiting || round >= 40) return;

    const timer = setTimeout(() => setRound((before) => before + 1), 3000);

    return () => clearTimeout(timer);
  }, [waiting, round]);

  useEffect(() => {
    let live = true;

    api.clinic.appointments[":id"].$get({ param: { id } }).then(
      async (response) => {
        if (!live) return;

        if (response.status === 200) {
          setDetail(await response.json());

          return;
        }

        // Any refusal drops what was shown. Another clinic's, or another doctor's for a doctor's
        // account, is a 404: not found. Signed out (the account was removed): the sign-in form.
        const refusal = refusalOf(response.status);

        if (refusal === "signed-out") lost();
        setDetail(refusal === "missing" ? "missing" : "failed");
      },
      () => live && setDetail("failed"),
    );

    return () => {
      live = false;
    };
  }, [id, round, lost]);

  // Opened from the calendar or the list (their links say so): Back returns there, to the same
  // week or the same list. Opened by its address: Back is the calendar.
  const navigate = useNavigate();
  const cameFromPortal = useLocation().state?.inPortal === true;

  const back = (
    <Button
      variant="ghost"
      size="sm"
      className="-ml-2.5 justify-self-start max-md:h-11"
      nativeButton={false}
      render={
        <Link
          to="/clinic"
          onClick={(event) => {
            if (!cameFromPortal) return;
            event.preventDefault();
            navigate(-1);
          }}
        />
      }
    >
      <Icon icon={ArrowLeft01Icon} />
      {t.back}
    </Button>
  );

  if (detail === undefined) {
    return (
      <div className="grid gap-4">
        {back}
        <Skeleton className="h-96" />
      </div>
    );
  }

  if (detail === "missing") {
    return (
      <div className="grid gap-4">
        {back}
        <p className="text-muted-foreground" data-testid="appointment-not-found">
          {t.appointmentNotFound}
        </p>
      </div>
    );
  }

  if (detail === "failed") {
    return (
      <div className="grid gap-4">
        {back}
        <p className="text-destructive">{t.loadFailed}</p>
      </div>
    );
  }

  const { appointment, timezone } = detail;
  const severity = appointment.report?.severity;

  return (
    // Capped, so the report's lines stay readable on a very wide screen. With two columns (lg)
    // the page is as tall as the window (`data-clinic-fill`, see Shell.tsx): the header, the
    // summary and the tabs stay, and the open tab's panel and the body column scroll inside.
    // Stacked (a phone, a narrow window) the page scrolls and the transcript is capped.
    <article
      className="grid max-w-7xl grid-cols-[minmax(0,1fr)] gap-4 lg:min-h-0 lg:flex-1 lg:grid-rows-[auto_auto_minmax(0,1fr)]"
      data-clinic-fill
    >
      {back}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-2xl font-semibold tracking-tight wrap-anywhere">
            {appointment.patientName ?? "–"}
          </h2>
          <p data-testid="patient-basics" className="text-sm text-muted-foreground">
            {basicsLine(appointment, language)}
          </p>
          <p className="text-sm text-muted-foreground">
            {longDay(appointment.startsAt, timezone, language)} ·{" "}
            {timeOfDay(appointment.startsAt, timezone, language)} · {t.with}{" "}
            {appointment.doctorName}
          </p>
        </div>
        <IntakeBadge status={appointment.intakeStatus} />
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:grid-rows-[minmax(0,1fr)] lg:items-stretch">
        <BodyColumn intakeId={appointment.clinical ? appointment.intakeId : null} />

        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-rows-[auto_minmax(0,1fr)]">
          <Card>
            <CardContent className="flex flex-col items-start gap-4 sm:flex-row">
              {severity !== undefined && (
                <div className="grid shrink-0 place-items-center rounded-sm bg-muted px-3 py-2">
                  <span className="text-3xl font-semibold tabular-nums">{severity}</span>
                  <span className="text-xs text-muted-foreground">{t.severity} /10</span>
                </div>
              )}
              <p className="min-w-0 text-base leading-relaxed wrap-anywhere">
                {appointment.summary ?? t.noSummary}
              </p>
            </CardContent>
          </Card>

          <Tabs defaultValue="report" className="lg:min-h-0">
            {/* Arrow keys switch the tab at once: both panels are already loaded. */}
            <TabsList className="max-w-full overflow-x-auto max-md:h-11!" activateOnFocus>
              <TabsTrigger value="report">{t.report}</TabsTrigger>
              <TabsTrigger value="transcript">{t.transcript}</TabsTrigger>
            </TabsList>
            {/* A hidden panel is unmounted, so the transcript opens at its top every time. */}
            <TabsContent value="report" className="pt-2 lg:flex lg:min-h-0 lg:flex-col">
              {appointment.report ? (
                <ScrollBox label={t.reportScroll} testId="report-scroll" {...fillsPanel}>
                  <ReportGrid report={appointment.report} />
                </ScrollBox>
              ) : (
                <p className="text-sm text-muted-foreground" data-testid="report-pending">
                  {waiting ? t.reportPending : t.noReport}
                </p>
              )}
            </TabsContent>
            <TabsContent value="transcript" className="pt-2 lg:flex lg:min-h-0 lg:flex-col">
              <Transcript turns={appointment.turns} language={appointment.intakeLanguage} />
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </article>
  );
}

/**
 * The body picture and the list under it. On a wide screen the picture keeps its size and the
 * column scrolls when the list is long, its bottom edge faded while there is more; the padding
 * keeps the controls' focus rings inside what the column shows. Its controls are Tab stops
 * already, so the column isn't one.
 */
function BodyColumn({ intakeId }: { intakeId: string | null }) {
  const t = useStrings(strings);
  const column = useRef<HTMLElement>(null);

  useScrollEdges(column, false);

  return (
    <section
      ref={column}
      aria-label={t.bodyPicture}
      className="min-w-0 lg:fade-edges lg:-m-1 lg:overflow-y-auto lg:overscroll-contain lg:p-1"
      data-testid="body-column"
    >
      <h3 className="mb-2 text-sm font-medium text-muted-foreground">{t.bodyPicture}</h3>
      {intakeId && <BodyPins intakeId={intakeId} readOnly />}
    </section>
  );
}

/**
 * On a wide screen a panel's scroll box takes the height the tab panel has left and keeps a
 * scroll to itself; on a phone it hands the scroll on to the page at its end.
 */
const fillsPanel = {
  frameClassName: "lg:flex lg:min-h-0 lg:flex-1 lg:flex-col",
  className: "pr-2 lg:min-h-0 lg:flex-1 lg:overscroll-contain",
};

/** From this length a field takes the whole row instead of one of two columns. */
const longField = 240;

function ReportGrid({ report }: { report: Report }) {
  const t = useStrings(strings);
  // A field the model left out or left blank reads "–": not mentioned.
  const entries = fields.map((field) => ({ field, text: report[field]?.trim() || undefined }));

  // A report with nothing in it says so once, instead of nine dashes.
  if (entries.every((entry) => !entry.text) && report.patient_quotes.length === 0) {
    return (
      <p className="text-sm text-muted-foreground" data-testid="report-empty">
        {t.reportEmpty}
      </p>
    );
  }

  return (
    <div className="grid gap-4">
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {entries.map(({ field, text }) => (
          <div
            key={field}
            className={`min-w-0 ${text && text.length > longField ? "sm:col-span-2" : ""}`}
          >
            <dt className="text-xs text-muted-foreground">{t[`field_${field}`]}</dt>
            <dd className={`text-sm wrap-anywhere ${text ? "" : "text-muted-foreground"}`}>
              {text ?? "–"}
            </dd>
          </div>
        ))}
      </dl>
      {report.patient_quotes.length > 0 && (
        <figure className="grid gap-2">
          <figcaption className="text-xs text-muted-foreground">{t.quotes}</figcaption>
          {report.patient_quotes.map((quote) => (
            <blockquote
              key={quote}
              className="border-l-2 border-primary/60 pl-3 text-sm wrap-anywhere italic"
            >
              „{quote}“
            </blockquote>
          ))}
        </figure>
      )}
    </div>
  );
}

/**
 * The record of what was said, in the language it was said in: switching the portal's language
 * doesn't translate it, and one line says so.
 */
function Transcript({
  turns,
  language,
}: {
  turns: Appointment["turns"];
  language: Appointment["intakeLanguage"];
}) {
  const t = useStrings(strings);

  if (turns.length === 0) return <p className="text-sm text-muted-foreground">{t.noTurns}</p>;

  return (
    <div className="grid gap-2 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
      {(language === "de" || language === "en") && (
        <p className="text-xs text-muted-foreground" data-testid="transcript-language">
          {t[`spokenIn_${language}`]}
        </p>
      )}
      {/* On a phone the page scrolls too, so the conversation is capped at 70% of the screen. */}
      <ScrollBox
        label={t.transcriptScroll}
        testId="transcript-scroll"
        frameClassName={fillsPanel.frameClassName}
        className={`max-lg:max-h-[70dvh] ${fillsPanel.className}`}
      >
        <ol className="grid gap-2" lang={language ?? undefined}>
          {turns.map((turn) => (
            <li
              key={turn.id}
              className={
                turn.role === "patient"
                  ? "ml-8 rounded-lg rounded-br-sm bg-muted px-3 py-2 text-sm wrap-anywhere"
                  : "mr-8 rounded-lg rounded-bl-sm border px-3 py-2 text-sm wrap-anywhere"
              }
            >
              <span className="block text-xs text-muted-foreground">
                {turn.role === "patient" ? t.patientRole : t.agentRole}
              </span>
              {turn.text}
            </li>
          ))}
        </ol>
      </ScrollBox>
    </div>
  );
}
