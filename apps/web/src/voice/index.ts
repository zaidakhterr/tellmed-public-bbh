import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api.ts";
import type { Language } from "../i18n/index.ts";
import { type Activity, quiet } from "./activity.ts";
import {
  createEngine,
  type EngineEvents,
  type MicrophoneSettings,
  type VoiceState,
  voiceSupported,
} from "./engine.ts";
import type { GateReading } from "./gate.ts";

export type { Activity } from "./activity.ts";

export {
  audioReady,
  gateEnabled,
  type MicrophoneSettings,
  muteWhileSpeaking,
  primeAudio,
  setGateEnabled,
  setMuteWhileSpeaking,
} from "./engine.ts";

export type { GateReading } from "./gate.ts";

/** `unavailable`: no microphone, no permission, or no voice key on the server. */
export type { VoiceState };

export type VoiceOptions = {
  language: Language;
  /** Fires when the patient finishes a spoken turn (a pause ends it). */
  onUtterance: (text: string) => void;
};

export type Voice = {
  state: VoiceState;
  /** Open the microphone and start listening. */
  start: () => Promise<void>;
  /** Close the microphone and stop speaking. */
  stop: () => void;
  /** Say `text`; resolves when it has been spoken or was interrupted. */
  speak: (text: string) => Promise<void>;
  /** Cut off whatever is being said, as when the patient talks over it. */
  interrupt: () => void;
  /** The patient's voice after the gate, 0 to 1, read per animation frame (no render). */
  level: () => number;
  /** The agent's own speech as it plays, 0 to 1, read per animation frame; 0 while silent. */
  speechLevel: () => number;
  /** Hold the microphone: silence goes out and nothing is heard, the session stays open. */
  hold: (on: boolean) => void;
  /** The microphone is open (or opening) right now, without waiting for a render. */
  listening: () => boolean;
};

/**
 * `useVoice` plus the words heard so far in the current turn, and `activity`:
 * whether the patient's voice is passing the gate now and whether the room is
 * too loud (renders only when either changes). With `meter`
 * (the /dev/voice test page) also the microphone gate's readings and what the
 * browser granted for the microphone; without it the gate's dozen readings a
 * second cause no renders.
 */
export function useVoiceWithTranscript(
  { language, onUtterance }: VoiceOptions,
  { meter = false }: { meter?: boolean } = {},
) {
  const [state, setState] = useState<VoiceState>(() => (voiceSupported() ? "off" : "unavailable"));
  const [transcript, setTranscript] = useState("");
  const [gate, setGate] = useState<GateReading>();
  const [microphone, setMicrophone] = useState<MicrophoneSettings>();
  const [activity, setActivity] = useState<Activity>(quiet);

  const events = useRef<EngineEvents>({
    state: setState,
    utterance: onUtterance,
    transcript: setTranscript,
    activity: setActivity,
  });

  if (meter) {
    events.current.gate = setGate;
    events.current.microphone = setMicrophone;
  }

  const spoken = useRef(language);

  useEffect(() => {
    events.current.utterance = onUtterance;
  }, [onUtterance]);

  const [engine] = useState(() =>
    createEngine(
      () => events.current,
      () => spoken.current,
    ),
  );

  // A new language takes effect on the next turn: listening restarts with it.
  useEffect(() => {
    if (spoken.current === language) return;
    spoken.current = language;

    if (engine.listening()) {
      engine.stop();
      void engine.start();
    }
  }, [engine, language]);

  useEffect(() => {
    void api.health
      .$get()
      .then((response) => response.json())
      .then((body) => {
        if (!body.partners.gradium) engine.disable();
      })
      .catch(() => {});
  }, [engine]);

  // Leaving the page closes the microphone and both Gradium sessions.
  useEffect(() => () => engine.stop(), [engine]);

  const voice = useMemo<Voice>(
    () => ({
      state,
      start: engine.start,
      stop: engine.stop,
      speak: engine.speak,
      interrupt: engine.interrupt,
      level: engine.level,
      speechLevel: engine.speechLevel,
      hold: engine.hold,
      listening: engine.listening,
    }),
    [engine, state],
  );

  return { voice, transcript, gate, microphone, activity };
}

/**
 * Hands-free voice for the intake: Gradium realtime speech-to-text with pause
 * detection in, realtime text-to-speech out. Talking over the agent stops it.
 * The functions keep their identity across renders.
 */
export function useVoice(options: VoiceOptions): Voice {
  return useVoiceWithTranscript(options).voice;
}
