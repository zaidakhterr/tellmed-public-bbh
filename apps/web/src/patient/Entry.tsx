import { CallIcon } from "@hugeicons/core-free-icons";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { toast } from "sonner";
import { Icon } from "@/components/Icon.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Label } from "@/components/ui/label.tsx";
import { api, failure } from "../api.ts";
import { useLanguage, useStrings } from "../i18n/index.ts";
import { primeAudio } from "../voice/index.ts";
import { strings } from "./entry-strings.ts";
import {
  isCurrentSession,
  sessionChanged,
  sessionGeneration,
  sessionKey,
  tellOtherTabs,
} from "./sessionGeneration.ts";

type Me = {
  name: string | null;
  clinicSlug: string;
  phone: string;
  dateOfBirth: string | null;
  age: number | null;
  heightCm: number | null;
  weightKg: number | null;
};

type Appointment = { id: string; startsAt: string; doctor: string };

type Loaded =
  | { kind: "loading" }
  | { kind: "missing" }
  | { kind: "ready"; clinicName: string; me: Me | undefined; appointments: Appointment[] };

/** The screen right after a sign-out: the clinic's name stays, nothing of the patient does. */
function signedOut(loaded: Loaded): Loaded {
  return loaded.kind === "ready" ? { ...loaded, me: undefined, appointments: [] } : loaded;
}

/** Same rule as the server: `+`, then 7 to 15 digits. */
function looksLikePhone(input: string): boolean {
  const compact = input.replace(/[\s\-().]/g, "").replace(/^00/, "+");

  return /^\+[1-9]\d{6,14}$/.test(compact);
}

async function load(slug: string): Promise<Loaded> {
  // All three at once: one after the other, each waits a round trip on a phone's network.
  // Signed out, the last two answer 401 without a query.
  const [clinicResponse, meResponse, listResponse] = await Promise.all([
    api.patient.clinic[":slug"].$get({ param: { slug } }),
    api.patient.me.$get(),
    api.patient.appointments.$get(),
  ]);

  if (!clinicResponse.ok) return { kind: "missing" };

  const clinic = await clinicResponse.json();
  const me = meResponse.ok ? await meResponse.json() : undefined;

  // Signed in at another clinic counts as not signed in here.
  if (!me || me.clinicSlug !== slug) {
    return { kind: "ready", clinicName: clinic.name, me: undefined, appointments: [] };
  }

  const appointments = listResponse.ok ? (await listResponse.json()).appointments : [];

  return { kind: "ready", clinicName: clinic.name, me, appointments };
}

/**
 * The patient pressed Call and then followed the shown sign-in link: that is
 * a full page load, so the link's page goes on into the conversation by
 * itself. Kept for this tab only, and used once.
 */
const callingKey = "tellmed.calling";

function rememberCalling(slug: string) {
  try {
    sessionStorage.setItem(callingKey, slug);
  } catch {
    // Storage blocked: the patient lands on the call button and taps it again.
  }
}

function forgetCalling() {
  try {
    sessionStorage.removeItem(callingKey);
  } catch {
    // Storage blocked: nothing was kept.
  }
}

function takeCalling(slug: string): boolean {
  try {
    const calling = sessionStorage.getItem(callingKey) === slug;

    sessionStorage.removeItem(callingKey);

    return calling;
  } catch {
    return false;
  }
}

/** /c/:slug: the clinic's call screen. */
export function Entry() {
  const { slug = "" } = useParams();

  return <CallScreen slug={slug} />;
}

/**
 * One big call button. Signed in, it opens the conversation with voice on;
 * otherwise it asks for the phone number first and shows the sign-in link.
 */
export function CallScreen({ slug }: { slug: string }) {
  const t = useStrings(strings);
  const { language } = useLanguage();
  const navigate = useNavigate();
  const [loaded, setLoaded] = useState<Loaded>({ kind: "loading" });
  const [step, setStep] = useState<"call" | "phone" | "connecting">("call");
  const forwarded = useRef(false);
  // `?link=expired`: the server sent an expired sign-in link back here. Kept for this visit, the
  // marker itself leaves the address.
  const [searchParams, setSearchParams] = useSearchParams();
  const [linkExpired] = useState(() => searchParams.get("link") === "expired");

  useEffect(() => {
    if (searchParams.has("link")) setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  // Each answer is shown only while the session it was requested for is still this tab's
  // (sessionGeneration.ts), and only for the clinic it was asked for.
  useEffect(() => {
    let live = true;
    const started = sessionGeneration();
    const current = () => live && isCurrentSession(started);

    load(slug).then(
      (next) => current() && setLoaded(next),
      () => current() && setLoaded({ kind: "missing" }),
    );

    return () => {
      live = false;
    };
  }, [slug]);

  // Signed out, or signed in through a link, in another tab of this browser: this tab drops what
  // it shows at once and loads again for the session the browser now has.
  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== sessionKey) return;

      sessionChanged();
      forgetCalling();
      setStep("call");
      setLoaded(signedOut);
      reloadSignedOut(slug);
    }

    window.addEventListener("storage", onStorage);

    return () => window.removeEventListener("storage", onStorage);
  }, [slug]);

  /** The patient's open intake (or a new one), then the conversation. */
  async function open(call: boolean) {
    setStep("connecting");

    try {
      const response = await api.patient.intake.$post({ json: { language } });

      if (!response.ok) throw await failure(response);

      const intake = await response.json();

      navigate(`/c/${slug}/intake/${intake.id}`, { state: { call } });
    } catch {
      toast.error(t.failed, { id: "entry-failed" });
      setStep("call");
    }
  }

  // Back from the sign-in link after pressing Call: straight on into the conversation.
  useEffect(() => {
    if (loaded.kind !== "ready" || !loaded.me || forwarded.current) return;
    forwarded.current = true;

    if (takeCalling(slug)) void open(false);
  });

  function call() {
    if (loaded.kind !== "ready") return;

    if (!loaded.me) {
      setStep("phone");

      return;
    }

    // Inside the tap: audio is allowed from now on (a new context may still be resuming, so the
    // intake checks again before it starts voice by itself).
    primeAudio();
    void open(true);
  }

  /**
   * The session ends on the server; the screen drops the patient's name, details and
   * appointments at once and then loads again, signed out. A reload that fails leaves the
   * signed-out screen, never the old data.
   */
  async function signOut() {
    try {
      // A POST through the API client also drops the early answers of the first load (early.ts).
      const response = await api.patient.logout.$post();

      if (!response.ok) throw await failure(response);
    } catch {
      toast.error(t.failed, { id: "sign-out-failed" });

      return;
    }

    sessionChanged();
    tellOtherTabs();
    forgetCalling();
    setStep("call");
    setLoaded(signedOut);
    reloadSignedOut(slug);
  }

  /** Loads the screen again for the new session; a failure leaves the signed-out screen. */
  function reloadSignedOut(clinic: string) {
    const started = sessionGeneration();

    load(clinic).then(
      (next) => isCurrentSession(started) && setLoaded(next),
      () => undefined,
    );
  }

  if (loaded.kind === "loading") return <Screen late>{t.loading}</Screen>;

  if (loaded.kind === "missing") return <Screen>{t.unknownClinic}</Screen>;

  const { me, appointments } = loaded;

  return (
    <main className="mx-auto flex min-h-[calc(100svh-3rem)] max-w-md flex-col px-4 pt-10 pb-[max(2rem,env(safe-area-inset-bottom))]">
      <header className="grid gap-2 text-center">
        <h1 className="text-3xl font-semibold tracking-tight text-balance hyphens-auto [overflow-wrap:anywhere]">
          {loaded.clinicName}
        </h1>
        <p className="text-base text-pretty text-muted-foreground">
          {me?.name ? `${t.hello}, ${me.name}. ` : ""}
          {t.welcome}
        </p>
        {linkExpired && !me && (
          <p className="text-base text-pretty" role="status" data-testid="link-expired">
            {t.linkExpired}
          </p>
        )}
      </header>

      {step === "phone" ? (
        <PhoneStep slug={slug} />
      ) : (
        <div className="grid flex-1 place-content-center justify-items-center gap-4 py-10">
          <div className="relative grid place-items-center">
            {step === "call" && (
              <span
                aria-hidden="true"
                className="call-ring pointer-events-none absolute inset-0 rounded-full bg-primary/30"
              />
            )}
            <Button
              className="relative size-28 shadow-xl shadow-primary/25 [&_svg:not([class*='size-'])]:size-11"
              data-testid="call"
              aria-label={t.call}
              disabled={step === "connecting"}
              onClick={call}
            >
              <Icon icon={CallIcon} />
            </Button>
          </div>
          <p className="text-lg font-semibold" aria-hidden="true">
            {step === "connecting" ? t.connecting : t.call}
          </p>
        </div>
      )}

      {step !== "phone" && (
        <div className="grid gap-4">
          {appointments.length > 0 && <Appointments appointments={appointments} />}
          {me && <Details me={me} onSignOut={signOut} />}
        </div>
      )}
    </main>
  );
}

/** `late`: a line that only shows when the wait is long enough to notice (the loading line). */
function Screen({ children, late = false }: { children: string; late?: boolean }) {
  return (
    <main className="mx-auto max-w-md px-4 pt-10">
      <p className={`text-pretty text-muted-foreground ${late ? "late" : ""}`}>{children}</p>
    </main>
  );
}

function PhoneStep({ slug }: { slug: string }) {
  const t = useStrings(strings);
  const { language } = useLanguage();
  const [phone, setPhone] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ link?: string; texted: boolean }>();
  // With SMS keys the link comes only by text; when it could not be sent, the form stays.
  const [notTexted, setNotTexted] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();

    if (!looksLikePhone(phone)) {
      setInvalid(true);

      return;
    }

    setInvalid(false);
    setNotTexted(false);
    setBusy(true);

    try {
      const response = await api.patient.start.$post({ json: { slug, phone, language } });

      if (!response.ok) throw await failure(response);

      const answer: { link?: string; texted: boolean } = await response.json();

      if (answer.link === undefined && !answer.texted) setNotTexted(true);
      else setSent(answer);
    } catch {
      toast.error(t.failed, { id: "entry-failed" });
    } finally {
      setBusy(false);
    }
  }

  if (sent && sent.link === undefined) {
    return (
      <div className="enter mt-8 grid gap-4 rounded-xl bg-card p-5 shadow-sm ring-1 ring-foreground/6">
        <p className="text-base" role="status" data-testid="link-on-phone">
          {t.onPhone}
        </p>
      </div>
    );
  }

  if (sent) {
    return (
      <div className="enter mt-8 grid gap-4 rounded-xl bg-card p-5 shadow-sm ring-1 ring-foreground/6">
        <p className="text-base">{sent.texted ? t.texted : t.wouldText}</p>
        <Button
          size="lg"
          nativeButton={false}
          render={<a href={sent.link} onClick={() => rememberCalling(slug)} />}
        >
          {t.openLink}
        </Button>
      </div>
    );
  }

  return (
    <form
      className="enter mt-8 grid gap-4 rounded-xl bg-card p-5 shadow-sm ring-1 ring-foreground/6"
      onSubmit={submit}
      noValidate
    >
      <div className="grid gap-2">
        <Label htmlFor="phone" className="text-base">
          {t.phoneLabel}
        </Label>
        <Input
          id="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          enterKeyHint="send"
          placeholder="+49 151 2345678"
          className="h-12 px-5 text-base"
          value={phone}
          aria-invalid={invalid}
          aria-describedby="phone-hint"
          // The field appears because the patient pressed Call; the keyboard can come up.
          autoFocus
          onChange={(event) => setPhone(event.target.value)}
        />
        <p
          id="phone-hint"
          // Said aloud when it turns into the error, not while it is only the hint.
          role={invalid ? "alert" : undefined}
          className={`text-sm text-pretty ${invalid ? "text-destructive" : "text-muted-foreground"}`}
        >
          {invalid ? t.phoneInvalid : t.phoneHint}
        </p>
      </div>
      {notTexted && (
        <p role="alert" className="text-sm text-pretty text-destructive" data-testid="not-texted">
          {t.notTexted}
        </p>
      )}
      <Button type="submit" size="lg" disabled={busy}>
        {busy ? t.sending : t.send}
      </Button>
    </form>
  );
}

function Appointments({ appointments }: { appointments: Appointment[] }) {
  const t = useStrings(strings);
  const { language } = useLanguage();
  const locale = language === "de" ? "de-DE" : "en-GB";

  return (
    <section className="grid gap-2 rounded-xl bg-secondary/60 p-5">
      <h2 className="text-sm font-medium">{t.appointments}</h2>
      <ul className="grid gap-1 text-sm text-muted-foreground tabular-nums [overflow-wrap:anywhere]">
        {appointments.map((each) => (
          <li key={each.id}>
            {new Date(each.startsAt).toLocaleString(locale, {
              dateStyle: "medium",
              timeStyle: "short",
            })}{" "}
            {t.with} {each.doctor}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** `YYYY-MM-DD` as a date in the reader's language, read as a calendar day (no time zone). */
function longDate(day: string, locale: string): string {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);

  return new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, date)),
  );
}

/**
 * What the clinic has on file, read-only: only the fields that are known (a patient new to the
 * clinic sees their phone number), and the way to sign out on this phone. The values are blurred
 * until the patient taps them or Show, so a screen someone else can see (a demo, a waiting room)
 * gives nothing away; every load starts blurred.
 */
function Details({ me, onSignOut }: { me: Me; onSignOut: () => Promise<void> }) {
  const t = useStrings(strings);
  const { language } = useLanguage();
  const locale = language === "de" ? "de-DE" : "en-GB";
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(false);

  const unit = (value: number, name: string, unitDisplay: "long" | "short") =>
    new Intl.NumberFormat(locale, { style: "unit", unit: name, unitDisplay }).format(value);

  const fields: { key: string; label: string; value: string | undefined }[] = [
    { key: "name", label: t.name, value: me.name ?? undefined },
    { key: "phone", label: t.phone, value: me.phone },
    {
      key: "date-of-birth",
      label: t.born,
      value: me.dateOfBirth === null ? undefined : longDate(me.dateOfBirth, locale),
    },
    { key: "age", label: t.age, value: me.age === null ? undefined : unit(me.age, "year", "long") },
    {
      key: "height",
      label: t.height,
      value: me.heightCm === null ? undefined : unit(me.heightCm, "centimeter", "short"),
    },
    {
      key: "weight",
      label: t.weight,
      value: me.weightKg === null ? undefined : unit(me.weightKg, "kilogram", "short"),
    },
  ];

  async function signOut() {
    setBusy(true);
    await onSignOut();
    setBusy(false);
  }

  return (
    <section
      className="grid gap-3 rounded-xl bg-card p-5 ring-1 ring-foreground/6"
      aria-labelledby="your-details"
      data-testid="your-details"
    >
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h2 id="your-details" className="text-sm font-medium">
          {t.details}
        </h2>
        <Button
          variant="ghost"
          className="h-11 px-4"
          aria-pressed={shown}
          data-testid="details-toggle"
          onClick={() => setShown((now) => !now)}
        >
          {shown ? t.detailsHide : t.detailsShow}
        </Button>
      </div>
      <dl
        className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm"
        data-hidden={shown ? undefined : ""}
        onClick={shown ? undefined : () => setShown(true)}
      >
        {fields.flatMap(({ key, label, value }) =>
          value === undefined
            ? []
            : [
                <div key={key} className="contents" data-testid={`detail-${key}`}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd
                    className={
                      shown
                        ? "tabular-nums [overflow-wrap:anywhere]"
                        : "tabular-nums [overflow-wrap:anywhere] blur-sm select-none"
                    }
                  >
                    {value}
                  </dd>
                </div>,
              ],
        )}
      </dl>
      <p className="text-sm text-pretty text-muted-foreground">{t.detailsNote}</p>
      <Button
        variant="outline"
        className="h-11 justify-self-start px-5"
        data-testid="sign-out"
        disabled={busy}
        onClick={signOut}
      >
        {t.signOut}
      </Button>
    </section>
  );
}
