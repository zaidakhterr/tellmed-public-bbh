import { useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/button.tsx";
import { Label } from "@/components/ui/label.tsx";
import { useLanguage, useStrings } from "../i18n/index.ts";
import {
  type GateReading,
  gateEnabled,
  type MicrophoneSettings,
  muteWhileSpeaking,
  setGateEnabled,
  setMuteWhileSpeaking,
  useVoiceWithTranscript,
} from "./index.ts";
import { strings } from "./strings.ts";

type Strings = Record<keyof typeof strings.en, string>;

/** dB below full scale to a share of the meter: -90 dB is empty, 0 is full. */
function meterShare(db: number) {
  return `${Math.min(100, Math.max(0, ((db + 90) / 90) * 100))}%`;
}

function decibels(db: number | undefined) {
  return db === undefined ? "–" : `${Math.round(db)} dB`;
}

function GateMeter({ reading, t }: { reading: GateReading | undefined; t: Strings }) {
  if (!reading) return null;

  const modes = { learning: t.learning, gating: t.gating, loud: t.loud, off: t.gateOff };

  return (
    <section data-testid="voice-gate" data-open={reading.open} data-mode={reading.mode}>
      <h2 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {t.gateHeading}
      </h2>
      <p className="mt-1 text-sm">
        <strong>{reading.open ? t.gateOpen : t.gateClosed}</strong> · {modes[reading.mode]}
      </p>
      <div className="relative mt-2 h-3 overflow-hidden rounded-full bg-muted">
        <div
          className={`absolute inset-y-0 left-0 ${reading.open ? "bg-primary" : "bg-muted-foreground/40"}`}
          style={{ width: meterShare(reading.level) }}
        />
        <div
          className="absolute inset-y-0 w-0.5 bg-foreground"
          style={{ left: meterShare(reading.threshold) }}
        />
      </div>
      <p className="mt-1 text-xs text-muted-foreground tabular-nums">
        {t.level} {decibels(reading.level)} · {t.threshold} {decibels(reading.threshold)} · {t.room}{" "}
        {decibels(reading.room)} · {t.speaker} {decibels(reading.speaker)}
      </p>
      {reading.mode === "loud" && (
        <p className="mt-2 text-sm font-medium text-destructive" role="status">
          {t.tooLoud}
        </p>
      )}
    </section>
  );
}

function Granted({ settings, t }: { settings: MicrophoneSettings | undefined; t: Strings }) {
  if (!settings) return null;

  // Some browsers report a mode name instead of true or false.
  function said(value: boolean | string | undefined) {
    if (value === undefined) return t.unknown;

    if (value === true) return t.granted;

    if (value === false) return t.refused;

    return value;
  }

  return (
    <p className="text-xs text-muted-foreground" data-testid="voice-microphone">
      {t.microphone}: {t.echoCancellation} {said(settings.echoCancellation)} · {t.noiseSuppression}{" "}
      {said(settings.noiseSuppression)} · {t.autoGainControl} {said(settings.autoGainControl)} ·{" "}
      {t.voiceIsolation} {said(settings.voiceIsolation)}
    </p>
  );
}

/** /dev/voice: try listening, speaking and talking over the agent on a real phone. */
export function DevVoice() {
  const t = useStrings(strings);
  const { language } = useLanguage();
  const [last, setLast] = useState("");
  const [text, setText] = useState("");
  const [mute, setMute] = useState(muteWhileSpeaking);
  const [gateOn, setGateOn] = useState(gateEnabled);
  const [echoBack, setEchoBack] = useState(true);
  const speakRef = useRef<(text: string) => Promise<void>>(async () => {});
  const echoBackRef = useRef(echoBack);
  const youSaid = useRef(t.youSaid);

  youSaid.current = t.youSaid;
  echoBackRef.current = echoBack;

  const onUtterance = useCallback((said: string) => {
    setLast(said);

    if (echoBackRef.current) void speakRef.current(`${youSaid.current} ${said}`);
  }, []);

  const { voice, transcript, gate, microphone } = useVoiceWithTranscript(
    { language, onUtterance },
    { meter: true },
  );

  speakRef.current = voice.speak;

  const on = voice.state === "listening" || voice.state === "speaking";

  return (
    <main className="mx-auto flex max-w-md flex-col gap-5 px-4 pt-6 pb-10">
      <div>
        <h1 className="text-2xl font-semibold">{t.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t.intro}</p>
      </div>

      <p className="text-sm">
        {t.state}:{" "}
        <strong data-testid="voice-state" data-state={voice.state}>
          {t[voice.state]}
        </strong>
      </p>

      <div className="flex gap-2">
        <Button size="lg" onClick={() => (on ? voice.stop() : void voice.start())}>
          {on ? t.stop : t.start}
        </Button>
        <Button size="lg" variant="outline" onClick={voice.interrupt}>
          {t.interrupt}
        </Button>
      </div>

      <GateMeter reading={on ? gate : undefined} t={t} />
      <Granted settings={microphone} t={t} />

      <section>
        <h2 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {t.hearing}
        </h2>
        <p className="mt-1 min-h-6" data-testid="voice-transcript">
          {transcript}
        </p>
      </section>

      <section>
        <h2 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {t.last}
        </h2>
        <p className="mt-1 min-h-6 font-medium" data-testid="voice-last">
          {last || <span className="text-muted-foreground">{t.nothing}</span>}
        </p>
      </section>

      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void voice.speak(text || t.sample);
        }}
      >
        <Label htmlFor="voice-say">{t.say}</Label>
        <textarea
          id="voice-say"
          rows={3}
          value={text}
          placeholder={t.sample}
          onChange={(event) => setText(event.target.value)}
          className="rounded-xl border border-input bg-transparent p-3 text-base"
        />
        <Button type="submit" size="lg">
          {t.speak}
        </Button>
      </form>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={echoBack}
          onChange={(event) => setEchoBack(event.target.checked)}
        />
        {t.echoBack}
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={mute}
          onChange={(event) => {
            setMute(event.target.checked);
            setMuteWhileSpeaking(event.target.checked);
          }}
        />
        {t.echo}
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={gateOn}
          onChange={(event) => {
            setGateOn(event.target.checked);
            setGateEnabled(event.target.checked);
          }}
        />
        {t.gate}
      </label>
    </main>
  );
}
