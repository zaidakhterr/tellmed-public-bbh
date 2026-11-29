import {
  Loading03Icon,
  Mic01Icon,
  MicOff01Icon,
  SentIcon,
  VolumeHighIcon,
} from "@hugeicons/core-free-icons";
import type { InferResponseType } from "hono/client";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { Icon } from "@/components/Icon.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet.tsx";
import { api, failure } from "../api.ts";
import { useLanguage, useStrings } from "../i18n/index.ts";
import { audioReady, useVoiceWithTranscript } from "../voice/index.ts";
import { canTakeBack, continuesTurn, type Reply, timing } from "../voice/turns.ts";
import { BodyPins } from "./BodyPins.tsx";
import { Emergency } from "./intake/Emergency.tsx";
import { type Presence, PresenceBar } from "./intake/Presence.tsx";
import { useReducedMotion } from "./intake/screen.ts";
import { readTurn } from "./intake/stream.ts";
import { strings } from "./intake/strings.ts";
import { VoiceDock } from "./intake/VoiceDock.tsx";
import { type BookedSlot, SlotCard } from "./SlotCard.tsx";

type Turn = { role: "patient" | "agent"; text: string };

type Status = "open" | "completed" | "emergency";

type Action = "none" | "body_map" | "offer_slots" | "finish" | "emergency";

type Loading = "loading" | "ready" | "missing";

/** The answer to a turn: the plain turn's, and the streamed turn's final event. */
type TurnAnswer = InferResponseType<(typeof api.intake)[":id"]["turn"]["$post"], 200>;

/**
 * `live`: the words heard so far of a turn the patient is still speaking; each
 * new word settles in. `arrive`: a reply that just came eases in. `streaming`:
 * the agent's reply while it is made, not final yet, so it carries
 * `data-streaming` instead of `data-role` (drives and tests never read it).
 */
function Bubble({
  turn,
  live = false,
  arrive = false,
  streaming = false,
}: {
  turn: Turn;
  live?: boolean;
  arrive?: boolean;
  streaming?: boolean;
}) {
  const agent = turn.role === "agent";

  return (
    <div className={`flex ${agent ? "justify-start" : "justify-end"}`}>
      <p
        data-role={live || streaming ? undefined : turn.role}
        data-hearing={live || undefined}
        data-streaming={streaming || undefined}
        className={`max-w-[85%] rounded-lg px-4 py-2.5 text-base leading-snug break-words [overflow-wrap:anywhere] ${
          agent
            ? "origin-bottom-left rounded-bl-sm bg-muted text-foreground"
            : "origin-bottom-right rounded-br-sm bg-primary text-primary-foreground"
        } ${live ? "opacity-60" : ""} ${arrive ? "enter" : ""}`}
      >
        {live
          ? turn.text.split(" ").map((word, index) => (
              // Words only ever grow at the end, so the index is stable.
              <span key={`${index}-${word}`} className="word-in">
                {index > 0 ? " " : ""}
                {word}
              </span>
            ))
          : turn.text}
      </p>
    </div>
  );
}

/** The reply on its way, where it will appear. */
function Typing({ label }: { label: string }) {
  return (
    <div className="flex justify-start">
      <p
        className="enter flex h-11 items-center gap-1.5 rounded-lg rounded-bl-sm bg-muted px-4"
        role="img"
        aria-label={label}
      >
        {[0, 160, 320].map((delay) => (
          <span
            key={delay}
            className="typing-dot size-1.5 rounded-full bg-muted-foreground"
            style={{ animationDelay: `${delay}ms` }}
          />
        ))}
      </p>
    </div>
  );
}

/**
 * /c/:slug/intake/:intakeId: the conversation. Typing always works; voice,
 * the body picture and the slot card plug in through their own interfaces.
 */
export function Intake() {
  const { intakeId = "" } = useParams();
  const { language } = useLanguage();
  const t = useStrings(strings);
  const [loading, setLoading] = useState<Loading>("loading");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [status, setStatus] = useState<Status>("open");
  // Sticky: once the times are offered the card stays, whatever comes next.
  const [offered, setOffered] = useState(false);
  const [bodyAsked, setBodyAsked] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [pending, setPending] = useState(false);
  // The agent's reply as it is made, until its final words arrive (never spoken).
  const [streaming, setStreaming] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [booked, setBooked] = useState<BookedSlot | null>(null);
  // A new key remounts the slot card, so it loads the times again after the patient asked for others.
  const [slotRound, setSlotRound] = useState(0);
  // The microphone is held (sends silence) while the body picture is open.
  const [micHeld, setMicHeld] = useState(false);
  // Turns on screen when the intake loaded: only replies after these ease in.
  const [loadedTurns, setLoadedTurns] = useState(0);
  // Pins on the body picture right now, as the picture reports them.
  const pinCountRef = useRef(0);
  const pendingRef = useRef(false);
  // The sheet was opened by the agent's question, so closing it answers.
  const answerOnCloseRef = useRef(false);
  const languageRef = useRef(language);
  const endRef = useRef<HTMLDivElement>(null);
  // Voice mode was on at some point: the composer eases back in when it ends.
  const dockShownRef = useRef(false);
  const sendRef = useRef<(text: string, marked?: boolean) => Promise<void>>(async () => {});
  const spokenRef = useRef<(text: string) => void>(() => {});
  const turnStartedRef = useRef<() => void>(() => {});
  // Spoken turns go out one after another, so a continuation reaches the server after its start.
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  // The agent's last reply, to tell the rest of a turn from an answer to the reply.
  const replyRef = useRef<Reply>({ phase: "none" });
  // The reply being fetched is no longer wanted: the patient is still talking.
  const supersededRef = useRef(false);
  // The next spoken part belongs to the patient's last turn.
  const continuingRef = useRef(false);

  languageRef.current = language;

  const onUtterance = useCallback((text: string) => {
    spokenRef.current(text);
  }, []);

  const { voice, transcript, activity } = useVoiceWithTranscript({ language, onUtterance });
  const hearingRef = useRef("");

  // The first word of a new spoken turn.
  useEffect(() => {
    const started = transcript !== "" && hearingRef.current === "";

    hearingRef.current = transcript;

    if (started) turnStartedRef.current();
  }, [transcript]);
  const voiceRef = useRef(voice);
  // Replies are spoken only once the patient has turned voice on here, and until they turn it off.
  const voiceOnRef = useRef(false);

  voiceRef.current = voice;

  function say(text: string): Promise<void> {
    if (!voiceOnRef.current || voiceRef.current.state === "unavailable") return Promise.resolve();

    return voiceRef.current.speak(text);
  }

  function apply(action: Action) {
    if (action === "emergency") setStatus("emergency");

    if (action === "offer_slots") {
      setOffered(true);
      setSlotRound((round) => round + 1);
    }

    if (action === "body_map") {
      answerOnCloseRef.current = true;
      setBodyAsked(true);
      setSheetOpen(true);
    }
  }

  /**
   * The patient started speaking again. Before the reply has played (or just
   * as it starts), these words are the rest of their turn: the reply is taken
   * back and the next part goes out as the same turn. Later, it is barge-in.
   */
  function turnStarted() {
    if (continuingRef.current || !continuesTurn(replyRef.current, Date.now())) return;
    continuingRef.current = true;

    if (replyRef.current.phase === "waiting") {
      // The reply on its way is taken back: its partial bubble goes now, the rest is ignored.
      supersededRef.current = true;
      setStreaming(null);

      return;
    }

    voiceRef.current.interrupt();
    setTurns((previous) => (previous.at(-1)?.role === "agent" ? previous.slice(0, -1) : previous));

    // The body picture it asked for closes again; the agent asks once the patient is done.
    const reply = replyRef.current;

    if (reply.phase === "shown" && reply.action === "body_map") {
      answerOnCloseRef.current = false;
      setSheetOpen(false);
      setBodyAsked(false);
    }

    replyRef.current = { phase: "none" };
  }

  turnStartedRef.current = turnStarted;

  /** A spoken turn: never dropped, sent after the one before it. */
  function spoken(text: string) {
    queueRef.current = queueRef.current.then(() => {
      const continues = continuingRef.current;

      continuingRef.current = false;

      return post(text, { continues });
    });
  }

  spokenRef.current = spoken;

  /** A typed turn or the body picture's Done: one at a time, like the button. */
  async function send(text: string, marked = false) {
    if (pendingRef.current) return;

    const sent = queueRef.current.then(() => post(text, { marked }));

    queueRef.current = sent;
    await sent;
  }

  async function post(text: string, { marked = false, continues = false }) {
    const clean = text.trim();

    if (!clean) return;
    pendingRef.current = true;
    setPending(true);
    supersededRef.current = false;
    replyRef.current = { phase: "waiting" };
    setTurns((previous) => {
      const last = previous.at(-1);

      if (continues && last?.role === "patient") {
        return [...previous.slice(0, -1), { role: "patient", text: `${last.text} ${clean}` }];
      }

      return [...previous, { role: "patient", text: clean }];
    });

    // Once the server has the turn it is never sent again: a broken stream reloads the intake.
    let accepted = false;

    try {
      const response = await api.intake[":id"].turn.stream.$post({
        param: { id: intakeId },
        json: {
          text: clean,
          language: languageRef.current,
          marked: marked || undefined,
          continues: continues || undefined,
        },
      });

      if (!response.ok) throw await failure(response);
      accepted = true;

      if (!response.body) throw new Error("the turn has no stream");

      // The bubble appears with the first words and grows; the final answer replaces it.
      const result = await readTurn<TurnAnswer>(response.body, (text) => {
        if (!supersededRef.current) setStreaming(text);
      });

      setStreaming(null);

      if (supersededRef.current) {
        // The patient kept talking while this was fetched: the reply is
        // dropped (the server drops it too when the rest arrives), unless it
        // changed the intake; then the patient's words become the next turn.
        if (canTakeBack(result.action)) {
          replyRef.current = { phase: "none" };

          return;
        }

        continuingRef.current = false;
      }

      replyRef.current = { phase: "shown", at: Date.now(), action: result.action };

      if (result.say) {
        setTurns((previous) => [...previous, { role: "agent", text: result.say }]);

        const spoken = say(result.say);

        // On the emergency page voice ends, once the 112 line has been said.
        if (result.action === "emergency") void spoken.finally(() => voiceRef.current.stop());
      } else if (result.action === "emergency") {
        voiceRef.current.stop();
      }

      apply(result.action);
    } catch {
      setStreaming(null);
      replyRef.current = { phase: "none" };

      if (accepted) {
        await recover();
      } else {
        if (!continues) setTurns((previous) => previous.slice(0, -1));
        setDraft(clean);
        toast.error(t.sendFailed, { id: "send-failed" });
      }
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  sendRef.current = send;

  /**
   * The stream broke after the server took the turn: the server finishes and
   * saves it anyway, and the reload waits for that, so the reply shows (and is
   * said) as if it had come by the stream.
   */
  async function recover() {
    try {
      const response = await api.intake[":id"].$get({
        param: { id: intakeId },
        query: { language: languageRef.current },
      });

      if (!response.ok) throw await failure(response);

      const view = await response.json();
      const reply = view.turns.at(-1);
      const asked = view.facts.body_map === "asked" || view.facts.body_map === "reasked";

      setTurns(view.turns);
      setStatus(view.status);

      if (view.action === "offer_slots") apply("offer_slots");

      // No reply was saved (the model failed): the patient's words are kept, they can try again.
      if (reply?.role !== "agent") {
        toast.error(t.sendFailed, { id: "send-failed" });

        return;
      }

      replyRef.current = { phase: "shown", at: Date.now(), action: view.action };

      const spoken = say(reply.text);

      if (view.status === "emergency") void spoken.finally(() => voiceRef.current.stop());

      // Newly asked for the body picture: open it, as the final answer would have.
      if (asked && !bodyAsked) apply("body_map");
    } catch {
      toast.error(t.sendFailed, { id: "send-failed" });
    }
  }

  useEffect(() => {
    let current = true;

    async function load() {
      const response = await api.intake[":id"].$get({
        param: { id: intakeId },
        query: { language: languageRef.current },
      });

      if (!current) return;

      if (!response.ok) {
        setLoading("missing");

        return;
      }

      const view = await response.json();

      if (!current) return;
      setTurns(view.turns);
      setLoadedTurns(view.turns.length);
      setStatus(view.status);
      setOffered(view.action === "offer_slots");
      setBodyAsked(Boolean(view.facts.body_map));
      // Asked but not yet marked: after a reload, Done on the sheet still answers the question.
      answerOnCloseRef.current =
        view.facts.body_map === "asked" || view.facts.body_map === "reasked";
      setLoading("ready");
    }

    load().catch(() => setLoading("missing"));

    return () => {
      current = false;
    };
  }, [intakeId]);

  /** Resolves once no turn is on its way. */
  async function idle() {
    while (pendingRef.current) await new Promise((resolve) => setTimeout(resolve, 100));
  }

  /** Closed without a pin: the agent asks once more, then carries on without the picture. */
  async function skipBody() {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);

    try {
      const response = await api.intake[":id"]["body-skipped"].$post({
        param: { id: intakeId },
        json: { language: languageRef.current },
      });

      if (!response.ok) throw await failure(response);

      const result = await response.json();

      // Still asked after the first close: Done on the next opening answers the question.
      answerOnCloseRef.current = result.facts.body_map === "reasked";

      if (result.say) {
        setTurns((previous) => [...previous, { role: "agent", text: result.say }]);
        void say(result.say);
      }

      apply(result.action);
    } catch {
      toast.error(t.sendFailed, { id: "send-failed" });
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  function changeSheet(open: boolean) {
    setSheetOpen(open);

    if (!open && answerOnCloseRef.current) {
      answerOnCloseRef.current = false;

      // Done (or ×) with a mark answers the question; without one the spot is still missing.
      // A reply still on its way would swallow it, so wait for that first.
      void idle().then(() => (pinCountRef.current > 0 ? send(t.marked, true) : skipBody()));
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();

    const text = draft;

    setDraft("");
    void send(text);
  }

  async function toggleVoice() {
    if (voice.state === "off") {
      voiceOnRef.current = true;
      await voice.start();

      // Refused or unavailable: the conversation stays typed and silent.
      if (!voice.listening()) {
        voiceOnRef.current = false;

        return;
      }

      // The greeting was only on screen so far: say it once the patient opts into voice.
      const greeting = turns.at(-1);

      if (greeting?.role === "agent" && turns.length === 1) say(greeting.text);

      return;
    }

    voiceOnRef.current = false;
    voice.stop();
  }

  function onBooked(slot: BookedSlot) {
    setBooked(slot);
    toast.success(t.bookedTitle);

    // The conversation is over and nothing more is said: the microphone closes with it, so it
    // isn't left open with no control on screen (the dock and the composer both go).
    if (voice.state === "listening" || voice.state === "speaking") {
      voiceOnRef.current = false;
      voice.stop();
    }

    void api.intake[":id"].finish.$post({ param: { id: intakeId } }).catch(() => {});
  }

  const micOn = voice.state === "listening" || voice.state === "speaking";
  const closed = status === "completed" || booked !== null;
  // Voice mode: the dock at the bottom in place of the composer and the top presence bar.
  const voiceMode = micOn && !closed;

  dockShownRef.current ||= voiceMode;

  // Keep the newest message in view, also when the dock and the composer swap. A new turn
  // glides in. The first time (a reload with thirty turns) the end is simply there, a reply
  // or the patient's heard words growing word by word follow without a glide per word (the
  // heard bubble would otherwise grow out of sight under the dock), and so does everything
  // for a reader who asked for less motion.
  const lastTurn = turns.length;
  const reducedMotion = useReducedMotion();
  const scrolledRef = useRef(false);

  useEffect(() => {
    if (loading !== "ready") return;

    const glide = scrolledRef.current && streaming === null && !transcript && !reducedMotion;

    scrolledRef.current = true;
    endRef.current?.scrollIntoView({ behavior: glide ? "smooth" : "instant", block: "end" });
  }, [
    loading,
    lastTurn,
    pending,
    streaming,
    transcript,
    offered,
    booked,
    voiceMode,
    reducedMotion,
  ]);

  // While the body picture is open the microphone doesn't listen: in a loud
  // room other people's words would otherwise arrive as the answer. The take-back
  // window after the question stays open first, so "wait, and also…" still works.
  useEffect(() => {
    if (!sheetOpen || !micOn) return;

    const reply = replyRef.current;
    const since = reply.phase === "shown" ? Date.now() - reply.at : Number.POSITIVE_INFINITY;

    const timer = setTimeout(
      () => {
        voiceRef.current.hold(true);
        setMicHeld(true);
      },
      Math.max(0, timing.continueWithinMs - since),
    );

    return () => {
      clearTimeout(timer);
      voiceRef.current.hold(false);
      setMicHeld(false);
    };
  }, [sheetOpen, micOn]);

  // Arrived by the call button: voice starts by itself, greeting spoken, if
  // that tap allowed audio. Otherwise "Start talking" asks for the tap.
  const location = useLocation();
  const navigate = useNavigate();
  const callRef = useRef(location.state?.call === true);
  const toggleRef = useRef(toggleVoice);

  toggleRef.current = toggleVoice;

  useEffect(() => {
    if (loading !== "ready" || !callRef.current) return;
    callRef.current = false;
    // Once only: a reload of this page has no tap behind it.
    navigate(location.pathname, { replace: true, state: null });

    if (audioReady() && voiceRef.current.state === "off") void toggleRef.current();
  }, [loading, navigate, location.pathname]);

  if (loading === "loading") {
    return (
      <main className="mx-auto grid max-w-md place-items-center px-4 pt-24 text-muted-foreground">
        <span className="late">
          <Icon icon={Loading03Icon} className="size-6 animate-spin" label={t.loading} />
        </span>
      </main>
    );
  }

  if (loading === "missing") {
    return (
      <main className="mx-auto max-w-md px-4 pt-10">
        <p className="text-muted-foreground">{t.notFound}</p>
      </main>
    );
  }

  if (status === "emergency") return <Emergency />;

  const shownTurns: Turn[] =
    streaming === null ? turns : [...turns, { role: "agent", text: streaming }];

  // The composer shows only with voice off or unavailable; on, the dock replaces it.
  const micLabel = voice.state === "unavailable" ? t.micUnavailable : t.micStart;

  const presence: Presence = closed
    ? "done"
    : micHeld
      ? "held"
      : voice.state === "speaking"
        ? "speaking"
        : pending
          ? "thinking"
          : voice.state === "listening"
            ? activity.voiced || transcript
              ? "listening"
              : "waiting"
            : "resting";

  // Nothing said yet and voice not on: one clear way in, so nobody sits at a silent screen.
  const invite =
    voice.state === "off" &&
    status === "open" &&
    !closed &&
    !pending &&
    !turns.some((turn) => turn.role === "patient");

  // The patient's own voice passing the gate (never the room or the agent's reply), for drives.
  const voiced = micOn && !micHeld && !closed && activity.voiced;

  return (
    // Fills what the frame's header leaves (`data-fill`, see Frame.tsx); a browser without
    // `:has()` falls back to the header's usual height.
    <div
      className="mx-auto h-[calc(100dvh-3rem)] max-w-md supports-[selector(:has(*))]:h-full"
      data-fill
    >
      <main
        className="flex h-full flex-col"
        data-voice={voiced ? "voice" : micOn ? "quiet" : "off"}
      >
        <h1 className="sr-only">{t.title}</h1>
        {!voiceMode && (
          <div className="px-4 pt-3 pb-2">
            <PresenceBar presence={presence} />
          </div>
        )}
        <div
          className={`fade-top min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-2 ${voiceMode ? "pt-4" : "pt-3"}`}
        >
          <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5" data-testid="turns">
            {shownTurns.map((turn, index) => (
              // Turns only ever grow at the end, so the index is stable; the streamed reply
              // sits at the index its final turn takes, so it becomes that turn in place.
              <Bubble
                key={`${index}-${turn.role}`}
                turn={turn}
                arrive={turn.role === "agent" && index >= loadedTurns}
                streaming={index === turns.length}
              />
            ))}
            {transcript && <Bubble turn={{ role: "patient", text: transcript }} live />}
            {pending && streaming === null && <Typing label={t.presenceThinking} />}
            {invite && (
              <div className="enter grid justify-items-center gap-3 pt-8 pb-4 text-center">
                <Button
                  size="icon-lg"
                  className="size-20 shadow-lg shadow-primary/25 [&_svg:not([class*='size-'])]:size-8"
                  data-testid="start-talking"
                  aria-label={t.startTalking}
                  onClick={() => void toggleVoice()}
                >
                  <Icon icon={Mic01Icon} />
                </Button>
                <p className="text-base font-medium">{t.startTalking}</p>
                <p className="text-sm text-muted-foreground">{t.startHint}</p>
              </div>
            )}
            {((offered && status === "open") || status === "completed") && (
              <div className="enter pt-2" style={{ animationDelay: "80ms" }}>
                <SlotCard key={slotRound} intakeId={intakeId} onBooked={onBooked} />
              </div>
            )}
            {booked && (
              <p
                className="enter pt-2 text-center text-sm text-muted-foreground"
                data-testid="booked"
              >
                {t.bookedNote}
              </p>
            )}
            {status === "completed" && !booked && (
              <p className="pt-2 text-center text-sm text-muted-foreground">{t.finished}</p>
            )}
            <div ref={endRef} />
          </div>
        </div>

        {!closed && (
          <div className="grid gap-2 px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {micOn && activity.loud && (
              <p
                className="enter flex items-start gap-1.5 text-sm text-muted-foreground"
                role="status"
                data-testid="room-loud"
              >
                <Icon icon={VolumeHighIcon} className="mt-0.5 size-4 shrink-0" />
                {t.roomLoud}
              </p>
            )}
            {bodyAsked && !offered && (
              <Button
                variant="secondary"
                className="h-11 justify-self-start px-4"
                onClick={() => setSheetOpen(true)}
              >
                {t.bodyOpen}
              </Button>
            )}
            {voiceMode ? (
              <VoiceDock
                presence={presence}
                level={voice.level}
                speech={voice.speechLevel}
                onEnd={() => void toggleVoice()}
              />
            ) : (
              <form
                className={`flex flex-wrap items-center gap-2 ${dockShownRef.current ? "enter" : ""}`}
                onSubmit={submit}
              >
                <Button
                  type="button"
                  size="icon-lg"
                  variant="outline"
                  className="bg-card"
                  disabled={voice.state === "unavailable"}
                  aria-label={micLabel}
                  title={micLabel}
                  data-testid="mic"
                  onClick={() => void toggleVoice()}
                >
                  {voice.state === "unavailable" ? (
                    <Icon icon={MicOff01Icon} />
                  ) : (
                    <Icon icon={Mic01Icon} />
                  )}
                </Button>
                <Input
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder={t.placeholder}
                  aria-label={t.placeholder}
                  className="h-12 min-w-[6rem] flex-1 bg-card px-5 text-base shadow-xs dark:bg-card"
                  autoComplete="off"
                  enterKeyHint="send"
                />
                <Button
                  type="submit"
                  size="icon-lg"
                  disabled={pending || !draft.trim()}
                  aria-label={t.send}
                >
                  <Icon icon={SentIcon} />
                </Button>
              </form>
            )}
          </div>
        )}

        <Sheet open={sheetOpen} onOpenChange={changeSheet}>
          <SheetContent
            side="bottom"
            className="max-h-[92dvh] gap-2"
            onDragClose={() => changeSheet(false)}
          >
            <SheetHeader className="pb-1">
              <SheetTitle>{t.bodyTitle}</SheetTitle>
              <SheetDescription>{t.bodyHint}</SheetDescription>
              {micHeld && (
                // Beside the close button, so the picture below keeps its room.
                <p
                  className="enter absolute top-4 right-14 flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground"
                  role="status"
                  data-testid="mic-paused"
                >
                  <Icon icon={MicOff01Icon} className="size-3.5 shrink-0" />
                  {t.micPaused}
                </p>
              )}
            </SheetHeader>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4">
              <BodyPins
                intakeId={intakeId}
                onCount={(count) => {
                  pinCountRef.current = count;
                }}
              />
            </div>
            <SheetFooter>
              <Button size="lg" onClick={() => changeSheet(false)}>
                {t.bodyDone}
              </Button>
            </SheetFooter>
          </SheetContent>
        </Sheet>
      </main>
    </div>
  );
}
