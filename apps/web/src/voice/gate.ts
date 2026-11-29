/**
 * A near-field gate for the microphone. The patient holds the phone, so their
 * voice is much louder than anyone else in the room. The gate tracks two
 * levels from recent audio, the room (the loudest sound away from the
 * patient's words) and the speaker (what opens it), and passes audio only while it is
 * clearly nearer the speaker's level than the room's. Closed, it sends
 * silence, so the speech-to-text pause detection sees a pause even while the
 * room talks. Open, the audio goes through untouched.
 *
 * It works on 20 ms blocks. It keeps 160 ms buffered, so a word's first
 * consonant opens the gate before it is sent, and holds open 300 ms after the
 * last loud block, so it doesn't chatter between syllables.
 *
 * Pure, with no browser imports: `gate.test.ts` runs it in Node.
 *
 * What it can't do: a second person as close and as loud as the patient gets
 * through, and so does a sudden loud noise.
 */

/** Samples per block: 20 ms at 24 kHz. */
export const block = 480;

export const gateTiming = {
  /** Blocks kept buffered before a decision: 160 ms. */
  lookahead: 8,
  /** Blocks the gate stays open after the last loud block: 300 ms. */
  hold: 15,
  /** At first the gate is open while it learns the room: 500 ms. */
  warmup: 25,
  /** Speaker less than this many dB above the room: the room is too loud, stay open. */
  minGap: 6,
  /** Before the speaker is known, a block this many dB above the room opens the gate. */
  firstMargin: 10,
  /** Where between room and speaker the threshold sits: past halfway, so a block must be clearly nearer the speaker. */
  split: 0.6,
  /** A block within this many dB of the speaker's level is the speaker's own; the room learns nothing near it. */
  near: 6,
  /**
   * Room level: the loudest block heard away from the speaker's words, at
   * once, then falling at most this many dB per block (1.5 dB a second). A
   * fixed fall, because noise suppression drops the gaps between another
   * person's words to near silence, which would pull an average down at once.
   */
  roomFall: 0.03,
  /** Speaker level, per loud block: rises in about 1 s, so one bang moves it little; falls slower. */
  speakerUp: 0.02,
  speakerDown: 0.005,
  /** Speaker level falls by this many dB per quiet block (0.2 dB a second), so a quieter speaker is found again. */
  speakerDecay: 0.004,
  /**
   * The room is at least the quietest quarter of the last 3 s. That catches a
   * room as loud as the speaker, where no block is far enough from the speaker
   * to learn the room from.
   */
  recent: 150,
  quietShare: 0.25,
  /** The speaker is first known after this many loud blocks (160 ms), so a thump isn't taken for a voice. */
  firstBlocks: 8,
  /**
   * After this many blocks (4 s) with nothing above the threshold while
   * something voice-like sounds (the loudest tenth of the last 3 s at least
   * `firstMargin` above the quietest quarter), the speaker level falls this
   * many dB per block (2 dB a second) toward that loudest tenth. A patient who
   * moved the phone away, or a speaker level set by something louder, is cut
   * off for about 5 s at most. The clock stops while the agent speaks, so the
   * room stays out through a reply. The price: after about 5 s of another
   * voice alone, outside a reply, the gate lets it through until the patient
   * speaks again.
   */
  recoverAfter: 200,
  recoverRate: 0.04,
  loudShare: 0.9,
};

function quantile(levels: number[], share: number) {
  const sorted = levels.toSorted((a, b) => a - b);

  return sorted[Math.floor(share * (sorted.length - 1))] ?? -100;
}

/** Level of one block in dB below full scale; digital silence is -100. */
export function levelDb(samples: Float32Array): number {
  let sum = 0;

  for (const sample of samples) sum += sample * sample;

  const rms = Math.sqrt(sum / Math.max(1, samples.length));

  return Math.max(-100, 20 * Math.log10(rms + 1e-10));
}

/**
 * `learning`: the first half second, and until a voice clearly above the
 * room was heard; open, since it can't yet tell the patient from the room.
 * `gating`: closing on the room.
 * `loud`: the speaker isn't clearly louder than the room, so it stays open.
 * `off`: switched off, open.
 */
export type GateMode = "learning" | "gating" | "loud" | "off";

export type GateReading = {
  /** The decision for the block that leaves now (`lookahead` blocks old). */
  open: boolean;
  mode: GateMode;
  /** The newest block's level, in dB. */
  level: number;
  room: number;
  /** Undefined until something loud enough was heard. */
  speaker: number | undefined;
  threshold: number;
};

export type Gate = {
  /** Feed the next block's level; the decision lags by `lookahead` blocks. */
  next: (level: number) => GateReading | undefined;
};

export type GateOptions = {
  enabled: () => boolean;
  /** True while the agent speaks: the speaker level is kept as it is. */
  paused?: () => boolean;
};

export function createGate(options: GateOptions): Gate {
  const t = gateTiming;
  let index = -1;
  let room: number | undefined;
  let speaker: number | undefined;
  /** Index of the last block above the threshold. */
  let lastLoud = Number.NEGATIVE_INFINITY;
  /** Index of the last block near the speaker's level. */
  let lastNear = Number.NEGATIVE_INFINITY;
  const recent: number[] = [];
  /** Loud blocks before the speaker is known. */
  const first: number[] = [];
  /** Blocks since the last loud one, not counting those while paused. */
  let calm = 0;

  function threshold(base: number) {
    if (speaker === undefined) return base + t.firstMargin;

    return base + t.split * (speaker - base);
  }

  function next(level: number): GateReading | undefined {
    index += 1;
    room ??= level;
    recent.push(level);

    if (recent.length > t.recent) recent.shift();

    const quiet = quantile(recent, t.quietShare);
    const loud = level > threshold(Math.max(room, quiet));

    if (speaker === undefined && index - lastLoud > t.hold) first.length = 0;

    if (loud) {
      lastLoud = index;

      if (speaker !== undefined) {
        speaker += (level - speaker) * (level > speaker ? t.speakerUp : t.speakerDown);
      } else {
        // A possible first voice: the room learns nothing from it either.
        lastNear = index;
        first.push(level);

        if (first.length >= t.firstBlocks) speaker = quantile(first, 0.5);
      }
    }

    const paused = options.paused?.() ?? false;

    if (loud) calm = 0;
    else if (!paused) calm += 1;

    if (speaker !== undefined && !loud && !paused) speaker -= t.speakerDecay;

    const peak = quantile(recent, t.loudShare);

    if (
      speaker !== undefined &&
      calm > t.recoverAfter &&
      peak - quiet >= t.firstMargin &&
      speaker > peak
    ) {
      speaker = Math.max(peak, speaker - t.recoverRate);
    }

    if (speaker !== undefined && level >= speaker - t.near) lastNear = index;

    if (index < t.warmup) {
      // Learning: the lowest level so far is the room, so a patient who
      // talks from the first frame isn't taken for the room.
      room = Math.min(room, level);
    } else {
      // It always falls slowly, and rises only away from the speaker's own
      // words, so their quiet syllables never raise it; a quieter voice in
      // the room does, even while it holds the gate open.
      room -= t.roomFall;

      if (index - lastNear > t.hold) room = Math.max(level, room);
    }

    const base = Math.max(room, quiet);

    if (speaker !== undefined) speaker = Math.max(speaker, base);

    const decided = index - t.lookahead;

    if (decided < 0) return undefined;

    let mode: GateMode = "gating";

    if (!options.enabled()) mode = "off";
    else if (decided < t.warmup || speaker === undefined) mode = "learning";
    else if (speaker !== undefined && speaker - base < t.minGap) mode = "loud";

    // Open when a loud block is within `hold` before or `lookahead` after this one.
    const open = mode !== "gating" || lastLoud >= decided - t.hold;

    return { open, mode, level, room: base, speaker, threshold: threshold(base) };
  }

  return { next };
}

/**
 * The gate on a stream of frames: cuts each frame into blocks, delays the
 * audio by the look-ahead and sends a frame of the same length for each frame
 * in, zeroed where the gate is closed. Gradium's pause detection runs on the
 * frames it receives, so a closed gate must still send them.
 */
export function createGatedStream(
  options: GateOptions & {
    send: (frame: Float32Array) => void;
    report?: (reading: GateReading) => void;
  },
) {
  const gate = createGate(options);
  const pending: Float32Array[] = [];
  let out: Float32Array | undefined;
  let filled = 0;

  function emit(samples: Float32Array, open: boolean, size: number) {
    out ??= new Float32Array(size);

    if (open) out.set(samples, filled);
    filled += samples.length;

    if (filled >= size) {
      options.send(out);
      out = undefined;
      filled = 0;
    }
  }

  return {
    push(frame: Float32Array) {
      let reading: GateReading | undefined;

      for (let at = 0; at < frame.length; at += block) {
        const samples = frame.slice(at, at + block);

        const now = gate.next(levelDb(samples));

        pending.push(samples);

        if (now) {
          reading = now;

          const leaving = pending.shift();

          if (leaving) emit(leaving, now.open, frame.length);
        }
      }

      if (reading) options.report?.(reading);
    },
  };
}

/** The one page whose switch may turn the gate off (`/dev/voice`, the voice test page). */
export const gateTestPage = "/dev/voice";

/**
 * Whether the gate runs on the page at `path`. The switch remembered on the test page applies
 * there alone: every other page, the intake included, always keeps other voices out, whatever a
 * previous user of this browser switched.
 */
export function gateOnAt(path: string, remembered: boolean): boolean {
  return path === gateTestPage ? remembered : true;
}
