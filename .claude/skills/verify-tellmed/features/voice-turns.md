# Voice turn-taking

A spoken turn ends on a sure pause, not on the first gap: a pause after a filler or an unfinished
clause ("um", "and", "it", "also", "weil") stays inside the turn, a clear short answer is handed
over in about 1.4 s (English) or 0.8 s (German) after its last word. While the patient speaks,
their words grow in a faint bubble in the chat. If they go on talking before the agent's reply has
played (the reply is still being fetched, or it arrived less than 2 s ago and only asked a plain
question or for the body picture), the reply is taken back and the parts go out as one turn
(`continues: true`); later speech over the reply stops it and becomes the next turn (barge-in).

## Sub-features

- `pause`: when a turn ends (`apps/web/src/voice/turns.ts`, unit-tested on recorded sessions).
- `live`: the faint bubble of words heard so far (`[data-hearing]` on the intake screen).
- `continue`: `POST /api/intake/:id/turn` with `continues: true` joins the last patient turn and
  deletes the agent's replies after it; a taken-back body-picture question is asked again later.
- `barge-in`: speech over a playing reply stops it.

## How to get to it (user POV)

Open an intake (`/c/demo/intake/<id>`), tap the microphone, speak. Words appear in a faint bubble;
the turn is sent after the pause.

## Driving it with verify.ts

Preconditions: baseline (README). Gemini configured. No live voice session: the drive covers the
server's half and the rows, and the pause rule is covered by `pnpm test`.

- A new patient starts an intake and types the first part → the agent's reply is the last row.
- The rest is sent with `continues: true`, as the screen sends it → one patient row holding both
  parts, the first reply's row is gone, a new reply is the last row.
- Reload → one patient bubble with both parts.

## Gotchas

- The pause rule, the live bubble and taking back a reply need a microphone and live Gradium
  sessions, which drives must not open. To check them by hand, feed a WAV to headless Chrome as a
  fake microphone (`--use-file-for-fake-audio-capture=<wav>%noloop`) on the intake screen, at most
  two Gradium sessions at once (listening and speaking take both).
- Gradium sends a phrase's last word late (up to 2 s) unless flushed; the turn logic flushes to
  get it. A flush sent before any speech made it drop a later word in testing, so the logic only
  flushes after speech.
