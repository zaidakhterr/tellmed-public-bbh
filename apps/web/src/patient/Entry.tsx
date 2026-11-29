import { CallIcon } from "@hugeicons/core-free-icons";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { Icon } from "@/components/Icon.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Label } from "@/components/ui/label.tsx";
import { api, failure } from "../api.ts";
import { useLanguage, useStrings } from "../i18n/index.ts";
import { primeAudio } from "../voice/index.ts";
import { strings } from "./entry-strings.ts";

type Me = { name: string | null; clinicSlug: string };

type Appointment = { id: string; startsAt: string; doctor: string };

type Loaded =
  | { kind: "loading" }
  | { kind: "missing" }
  | { kind: "ready"; clinicName: string; me: Me | undefined; appointments: Appointment[] };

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

  useEffect(() => {
    load(slug).then(setLoaded, () => setLoaded({ kind: "missing" }));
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

      {appointments.length > 0 && step !== "phone" && <Appointments appointments={appointments} />}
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
