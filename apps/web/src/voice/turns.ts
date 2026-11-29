/**
 * Turn-taking on Gradium's realtime speech-to-text. The server sends one
 * `text` message per word and a `step` every 80 ms whose `vad` predicts, for
 * horizons of 0.5, 1, 2 and 3 s, how likely the speaker has stopped.
 *
 * Words arrive late: Gradium holds the last word of a phrase until more audio
 * or a flush comes (measured 28 Nov 2026: "don't" 1.8 s after it was said,
 * 0.3 s after a flush). So a turn ends in two stages:
 *
 * 1. Probe. Once something was said and the 1 s horizon says "probably
 *    stopped", ask for a flush. Its answer comes about 0.3 s later, after the
 *    words still held back.
 * 2. Decide. With every word in, end the turn when the silence is sure enough
 *    for how the words end: a finished phrase needs the 2 s horizon, a filler
 *    or an unfinished clause ("um", "and", "it", "also", "weil") needs the 3 s
 *    horizon and a long quiet, and ends after `fillerMaxQuiet` at the latest.
 *    Speech in between starts the probe over.
 *
 * Measured on recorded sessions (fixtures in `turns.fixture.json`): a short
 * answer is handed over 1.4 s (English) and 0.8 s (German) after its last
 * word, a pause of 1.6 s after "and" or "also" stays inside the turn.
 */
export type Prediction = { horizon_s: number; inactivity_prob: number };

/** Every number of the turn-taking, in one place. Seconds unless named `Ms`. */
export const timing = {
  /** One VAD step. */
  step: 0.08,
  /** Probe with a flush when the 1 s horizon reaches this after speech. */
  probe: 0.6,
  /** The VAD counts a step as speech below this on the 0.5 s horizon (two in a row). */
  speech: 0.3,
  /** A step is quiet at or above this on the 0.5 s horizon. */
  quiet: 0.5,
  /**
   * A finished phrase ends when the 2 s horizon reaches this and the last step
   * was quiet. No longer wait: steps pause while a flush is answered, and the
   * flush already cost 0.3 s.
   */
  done: 0.5,
  doneQuiet: 0.08,
  /** A filler or unfinished clause ends when the 3 s horizon reaches this… */
  filler: 0.9,
  /** …after at least this much quiet, */
  fillerQuiet: 1.2,
  /** …or this long after the probe came back with no speech since, so a turn never hangs. */
  fillerMaxQuiet: 2,
  /**
   * The patient's words that start within this long after the agent's reply
   * arrived are the rest of their turn, not an answer: words arrive 1 to 3 s
   * after they are said and the reply's audio starts about 0.5 s after it
   * arrives, so they were said before the patient heard the reply.
   */
  continueWithinMs: 2000,
} as const;

/** Words after which a speaker usually goes on. Compared lowercased, without punctuation. */
const trailing = new Set([
  // English fillers, conjunctions and words a clause can't end on.
  "um",
  "uh",
  "uhm",
  "erm",
  "hmm",
  "like",
  "and",
  "but",
  "or",
  "because",
  "if",
  "it",
  "it's",
  "the",
  "a",
  "an",
  "my",
  "to",
  "of",
  "with",
  // German. Gradium tends to drop "äh" and "ähm" from the text, so the conjunctions matter more.
  "äh",
  "ähm",
  "öh",
  "hm",
  "und",
  "also",
  "weil",
  "aber",
  "oder",
  "dass",
  "wenn",
  "dann",
  "der",
  "die",
  "das",
  "ein",
  "eine",
  "mein",
  "meine",
  "mit",
]);

/** True when the words so far end where a speaker usually goes on. */
export function endsOpen(words: string): boolean {
  const last = words.trim().split(/\s+/).at(-1) ?? "";

  return trailing.has(last.toLowerCase().replace(/[^\p{L}']/gu, ""));
}

/** What the session should do after a step. */
export type StepResult = { type: "flush"; id: number } | { type: "end"; said: string };

export type Turn = {
  /** Add a recognised word; returns the turn so far. */
  heard: (word: string) => string;
  /** Feed one VAD step: a flush to send, the finished utterance, or nothing. */
  step: (vad: Prediction[]) => StepResult | undefined;
  /** The server flushed `id`; returns the finished utterance when the turn ends now. */
  flushed: (id: number) => string | undefined;
};

function horizon(vad: Prediction[], seconds: number): number {
  return vad.find((each) => each.horizon_s === seconds)?.inactivity_prob ?? 0;
}

export function createTurn(): Turn {
  let words: string[] = [];
  /** Something was said since the last probe. */
  let spoke = false;
  /** The probe in flight. */
  let probing: number | undefined;
  let probes = 0;
  /** A probe came back since the last speech: every word is in. */
  let settled = false;
  let lowBefore = false;
  /** Seconds of quiet steps in a row. */
  let quietFor = 0;
  /** Seconds since the probe came back, while settled. */
  let settledFor = 0;
  let last: Prediction[] = [];

  function finish(): string | undefined {
    const said = words.join(" ");

    words = [];
    settled = false;

    return said || undefined;
  }

  /** The words are in: is the silence sure enough for how they end? */
  function over(): boolean {
    if (!settled || words.length === 0) return false;

    if (endsOpen(words.join(" "))) {
      return (
        settledFor >= timing.fillerMaxQuiet ||
        (quietFor >= timing.fillerQuiet && horizon(last, 3) >= timing.filler)
      );
    }

    return quietFor >= timing.doneQuiet && horizon(last, 2) >= timing.done;
  }

  return {
    heard(word) {
      const trimmed = word.trim();

      if (trimmed) {
        words.push(trimmed);

        // A word that arrives while a probe is out belongs to that probe.
        if (probing === undefined) {
          spoke = true;
          settled = false;
        }
      }

      return words.join(" ");
    },
    step(vad) {
      last = vad;

      const now = horizon(vad, 0.5);
      const low = now < timing.speech;

      // One low step is noise (the first step of a session often is); two are speech.
      if (low && lowBefore) {
        spoke = true;
        settled = false;
      }

      lowBefore = low;
      quietFor = now >= timing.quiet ? quietFor + timing.step : 0;
      settledFor = settled ? settledFor + timing.step : 0;

      if (probing === undefined && spoke && horizon(vad, 1) >= timing.probe) {
        spoke = false;
        probes += 1;
        probing = probes;

        return { type: "flush", id: probing };
      }

      if (over()) {
        const said = finish();

        if (said) return { type: "end", said };
      }

      return undefined;
    },
    flushed(id) {
      if (id !== probing) return undefined;
      probing = undefined;

      // Speech while the probe was out: more words are coming.
      if (spoke) return undefined;
      settled = true;
      settledFor = 0;

      return over() ? finish() : undefined;
    },
  };
}

/** Where the agent's last reply stands, as the intake screen sees it. */
export type Reply =
  | { phase: "none" }
  /** The patient's turn was sent; the reply isn't back. */
  | { phase: "waiting" }
  /** The reply arrived at `at` (ms) and asked for `action`. */
  | { phase: "shown"; at: number; action: string };

/**
 * Replies the screen and the server can take back. Offered times and an
 * emergency have already changed the intake; the body-picture question is
 * undone by the server (it asks again later).
 */
export function canTakeBack(action: string): boolean {
  return action === "none" || action === "body_map";
}

/**
 * True when the patient's words starting at `now` (ms) are the rest of their
 * last turn rather than an answer to the reply. Later words, or words after a
 * reply that can't be taken back, are barge-in: they stop the reply and
 * become the next turn.
 */
export function continuesTurn(reply: Reply, now: number): boolean {
  if (reply.phase === "waiting") return true;

  if (reply.phase === "shown") {
    return canTakeBack(reply.action) && now - reply.at < timing.continueWithinMs;
  }

  return false;
}
