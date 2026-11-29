import { GradiumClient, type SttRealtime, type TtsRealtime } from "@gradium/sdk";
import { api, failure } from "../api.ts";
import type { Language } from "../i18n/index.ts";
import { type Activity, createActivity, glowLevel } from "./activity.ts";
import { createGatedStream, type GateReading, gateOnAt } from "./gate.ts";
import { chunkWindows, levelAt, type SpokenWindow } from "./spoken.ts";
import { createTurn } from "./turns.ts";

/**
 * The browser side of voice: microphone to Gradium speech-to-text, Gradium
 * text-to-speech to the speaker. The SDK runs in the browser and opens its
 * WebSockets with a short-lived token from `POST /api/voice/token`.
 *
 * Gradium allows two sessions per key at once, so this keeps at most one
 * listening and one speaking session open.
 */

export type VoiceState = "off" | "listening" | "speaking" | "unavailable";

export type EngineEvents = {
  state: (state: VoiceState) => void;
  utterance: (text: string) => void;
  /** The turn heard so far; empty again once the turn is handed over. */
  transcript: (text: string) => void;
  /** The microphone gate, about 12 times a second while listening. */
  gate?: (reading: GateReading) => void;
  /** What the browser granted for the microphone. */
  microphone?: (settings: MicrophoneSettings) => void;
  /** The patient's voice heard now, and a room too loud; only on change. */
  activity?: (activity: Activity) => void;
};

/** `voiceIsolation` is newer than TypeScript's DOM types; browsers that don't know it leave it out. */
export type MicrophoneSettings = MediaTrackSettings & { voiceIsolation?: boolean };

/** Gradium's PCM: 24 kHz, 16-bit, mono, sent in 80 ms frames. */
const rate = 24_000;
const frame = 1920;

const muteKey = "tellmed.voice.mute";

/**
 * Echo fallback: while the agent speaks, send no microphone audio, so the
 * agent can't hear itself, at the cost of no talking over it. Off by default:
 * the browser's echo cancellation should be enough. Remembered per browser.
 */
export function muteWhileSpeaking(): boolean {
  try {
    return localStorage.getItem(muteKey) === "1";
  } catch {
    return false;
  }
}

export function setMuteWhileSpeaking(on: boolean) {
  try {
    localStorage.setItem(muteKey, on ? "1" : "0");
  } catch {
    // Storage blocked: the setting lasts for this page only.
    mutedHere = on;
  }
}

let mutedHere = false;

const gateKey = "tellmed.voice.gate";
let gateHere: boolean | undefined;

/**
 * The near-field gate's switch on /dev/voice (see `gate.ts`): on unless switched off there.
 * Remembered per browser, and applied on /dev/voice alone (`gateOnAt`).
 */
export function gateEnabled(): boolean {
  if (gateHere !== undefined) return gateHere;

  try {
    return localStorage.getItem(gateKey) !== "0";
  } catch {
    return true;
  }
}

export function setGateEnabled(on: boolean) {
  try {
    localStorage.setItem(gateKey, on ? "1" : "0");
  } catch {
    // Storage blocked: the setting lasts for this page only.
    gateHere = on;
  }
}

function muted() {
  return mutedHere || muteWhileSpeaking();
}

export function voiceSupported(): boolean {
  return "mediaDevices" in navigator && "AudioWorkletNode" in window;
}

/**
 * One audio context for the page, for both directions. A tap that leads to
 * voice (the call button) creates and resumes it inside the gesture, as
 * Safari requires; the intake screen then starts voice by itself only if it
 * is running.
 */
let shared: AudioContext | undefined;

function sharedAudio() {
  shared ??= new AudioContext({ sampleRate: rate });
  void shared.resume();

  return shared;
}

/** Call from a tap. True when audio can already play without another tap. */
export function primeAudio(): boolean {
  if (!voiceSupported()) return false;

  return sharedAudio().state === "running";
}

/** Audio was allowed on this page (a tap primed it), so voice may start without one. */
export function audioReady(): boolean {
  return shared?.state === "running";
}

async function credentials() {
  const response = await api.voice.token.$post();

  if (!response.ok) throw await failure(response);

  return response.json();
}

/** Cuts the microphone into 80 ms frames on the audio thread. */
const captureSource = `
class Capture extends AudioWorkletProcessor {
  constructor() { super(); this.frame = new Float32Array(${frame}); this.filled = 0; }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel) return true;
    let offset = 0;
    while (offset < channel.length) {
      const n = Math.min(channel.length - offset, ${frame} - this.filled);
      this.frame.set(channel.subarray(offset, offset + n), this.filled);
      this.filled += n;
      offset += n;
      if (this.filled === ${frame}) { this.port.postMessage(this.frame.slice()); this.filled = 0; }
    }
    return true;
  }
}
registerProcessor("tellmed-capture", Capture);
`;

export type Engine = {
  start: () => Promise<void>;
  stop: () => void;
  speak: (text: string) => Promise<void>;
  interrupt: () => void;
  /** No voice key on the server: stay unavailable. */
  disable: () => void;
  listening: () => boolean;
  /** The patient's voice after the gate, 0 to 1, for the glow; 0 while not listening. */
  level: () => number;
  /** The agent's own speech as it plays, 0 to 1, for the screen; 0 while nothing is playing. */
  speechLevel: () => number;
  /** Held: the microphone sends silence and nothing is heard, without closing the session. */
  hold: (on: boolean) => void;
};

export function createEngine(events: () => EngineEvents, language: () => Language): Engine {
  let worklet: Promise<void> | undefined;
  let microphone: MediaStream | undefined;
  let capture: AudioWorkletNode | undefined;
  let stt: SttRealtime | undefined;
  let listening = false;
  let speaking = false;
  let unavailable = !voiceSupported();
  let disabled = false;
  let speech: { stop: () => void; level: () => number } | undefined;
  /** Goes up on every stop, so a start still on its way knows it is stale. */
  let generation = 0;
  let level = 0;
  let held = false;
  const activity = createActivity();

  function settle(change: Activity | undefined) {
    if (change) events().activity?.(change);
  }

  function report() {
    let state: VoiceState = "off";

    if (speaking) state = "speaking";
    else if (unavailable || disabled) state = "unavailable";
    else if (listening) state = "listening";
    events().state(state);
  }

  /** One context for both directions; resumed on the tap that starts voice. */
  function audio() {
    return sharedAudio();
  }

  function release() {
    stt?.close();
    stt = undefined;
    capture?.port.close();
    capture?.disconnect();
    capture = undefined;

    for (const track of microphone?.getTracks() ?? []) track.stop();
    microphone = undefined;
    level = 0;
    settle(activity.reset());
  }

  function interrupt() {
    speech?.stop();
    speech = undefined;

    if (speaking) {
      speaking = false;
      report();
    }
  }

  async function listen(session: SttRealtime, mine: number) {
    const turn = createTurn();

    function handOver(said: string | undefined) {
      if (!said) return;
      events().transcript("");
      events().utterance(said);
    }

    try {
      for await (const message of session) {
        if (mine !== generation) break;

        if (message.type === "text") {
          if (speaking && muted()) continue;

          // The patient talks over the agent: the agent stops.
          if (speaking) interrupt();
          events().transcript(turn.heard(message.text));
        } else if (message.type === "step") {
          const next = turn.step(message.vad);

          if (next?.type === "flush") void session.sendFlush(next.id);

          if (next?.type === "end") handOver(next.said);
        } else if (message.type === "flushed") {
          handOver(turn.flushed(Number(message.flush_id)));
        } else if (message.type === "error") {
          console.warn("Gradium speech-to-text:", message.message);
        }
      }
    } catch (error) {
      console.warn("Gradium speech-to-text closed:", error);
    }

    if (mine === generation) {
      release();
      listening = false;
      report();
    }
  }

  async function start() {
    if (listening || disabled) return;
    listening = true;
    report();

    const mine = ++generation;
    const early: Float32Array[] = [];
    let open: SttRealtime | undefined;

    try {
      const sound = audio();

      worklet ??= sound.audioWorklet.addModule(
        URL.createObjectURL(new Blob([captureSource], { type: "text/javascript" })),
      );

      // Automatic gain control off: it turns the room up whenever the patient
      // pauses. Voice isolation where the browser has it; others ignore it.
      const constraints: MediaTrackConstraints & { voiceIsolation?: ConstrainBoolean } = {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: false,
        voiceIsolation: true,
      };

      // The microphone first, so a failure below always finds it and releases it.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: constraints });

      microphone = stream;

      const track = stream.getAudioTracks()[0];
      const granted: MicrophoneSettings = track?.getSettings() ?? {};

      events().microphone?.(granted);

      const [{ token }] = await Promise.all([credentials(), worklet]);

      if (mine !== generation) {
        release();

        return;
      }

      capture = new AudioWorkletNode(sound, "tellmed-capture", {
        numberOfInputs: 1,
        numberOfOutputs: 0,
      });
      sound.createMediaStreamSource(stream).connect(capture);

      // The gate runs here on every frame, before audio leaves the device. It
      // sends one frame per frame in, as silence while closed, so the pause
      // detection keeps its clock. Frames gated while the socket connects are
      // kept, so the first words survive.
      function deliver(frame: Float32Array) {
        if (open) void open.sendAudio(frame);
        else early.push(frame);
      }

      const gated = createGatedStream({
        // The test page's switch counts on that page only (gate.ts).
        enabled: () => gateOnAt(location.pathname, gateEnabled()),
        // While the agent speaks, the patient's level is kept, so the room stays out.
        paused: () => speaking,
        send(frame) {
          level = glowLevel(frame);
          deliver(frame);
        },
        report(reading) {
          events().gate?.(reading);
          settle(activity.next(reading, performance.now()));
        },
      });

      capture.port.onmessage = (event: MessageEvent<Float32Array>) => {
        if (speaking && muted()) return;

        // Held: silence of the same length goes out past the gate, so the
        // pause detection keeps its clock and the gate learns nothing from it.
        if (held) {
          deliver(new Float32Array(event.data.length));

          return;
        }

        gated.push(event.data);
      };

      const session = new GradiumClient({ token }).sttRealtime({
        input_format: "pcm",
        json_config: { language: language() },
      });

      stt = session;
      await session.connect();

      if (mine !== generation) {
        session.close();

        return;
      }

      for (const chunk of early.splice(0)) void session.sendAudio(chunk);
      open = session;
      unavailable = false;
      report();
      void listen(session, mine);
    } catch (error) {
      console.warn("Voice unavailable:", error);

      if (mine === generation) {
        release();
        listening = false;
        unavailable = true;
        report();
      }
    }
  }

  function stop() {
    generation += 1;
    interrupt();
    release();

    if (listening) {
      listening = false;
      report();
    }
  }

  function speak(text: string) {
    interrupt();

    if (!text.trim() || disabled) return Promise.resolve();

    const sound = audio();
    const sources: AudioBufferSourceNode[] = [];
    // What is queued to play, as levels on the audio clock, for the screen only.
    const spoken: SpokenWindow[] = [];
    let session: TtsRealtime | undefined;
    let stopped = false;
    let finish = () => {};

    const done = new Promise<void>((resolve) => {
      finish = resolve;
    });

    const current = {
      stop() {
        stopped = true;
        session?.close();
        spoken.length = 0;

        for (const source of sources) source.stop();
        finish();
      },
      level: () => levelAt(spoken, sound.currentTime),
    };

    speech = current;
    speaking = true;
    report();

    async function play() {
      const { token, voices } = await credentials();

      if (stopped) return;
      session = new GradiumClient({ token }).ttsRealtime({
        voice_id: voices[language()],
        output_format: "pcm_24000",
      });
      await session.connect();

      if (stopped) return;
      await session.sendText(text);
      await session.sendEos();

      // Each chunk is queued right after the one before, so playback starts
      // with the first chunk while the rest are still being made.
      let at = sound.currentTime + 0.05;

      for await (const message of session) {
        if (stopped) return;

        if (message.type === "audio") {
          const bytes = message.audio.slice();
          const samples = new Int16Array(bytes.buffer, 0, bytes.byteLength >> 1);
          const buffer = sound.createBuffer(1, samples.length, rate);
          const channel = buffer.getChannelData(0);
          const source = sound.createBufferSource();

          for (const [index, sample] of samples.entries()) channel[index] = sample / 32768;
          source.buffer = buffer;
          source.connect(sound.destination);
          at = Math.max(at, sound.currentTime + 0.02);
          spoken.push(...chunkWindows(channel, rate, at));
          source.start(at);
          at += buffer.duration;
          sources.push(source);
        } else if (message.type === "end_of_stream") {
          break;
        } else if (message.type === "error") {
          console.warn("Gradium text-to-speech:", message.message);
          break;
        }
      }

      session.close();

      const last = sources.at(-1);

      if (last) last.onended = () => finish();

      // Also by the clock: a context that never got its tap stays silent and
      // fires no `ended`, and the caller must not wait forever.
      setTimeout(finish, Math.max(0, at - sound.currentTime) * 1000 + 500);
    }

    play()
      .catch((error: Error) => {
        console.warn("Speech failed:", error);
        finish();
      })
      .finally(() => {
        if (stopped) session?.close();
      });

    return done.then(() => {
      session?.close();

      if (speech === current) {
        speech = undefined;
        speaking = false;
        report();
      }
    });
  }

  return {
    start,
    stop,
    speak,
    interrupt,
    disable() {
      disabled = true;
      stop();
      report();
    },
    listening: () => listening,
    level: () => (listening && !held ? level : 0),
    speechLevel: () => speech?.level() ?? 0,
    hold(on) {
      if (held === on) return;
      held = on;
      level = 0;

      if (on) settle(activity.reset());
    },
  };
}
