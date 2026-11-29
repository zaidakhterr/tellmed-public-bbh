# Expressive screen

The intake screen shows who is listening, thinking and speaking. Typing, the assistant's face (a flat disc whose eyes turn as on a ball) and its name head the
conversation with a status line, a typing bubble marks where the reply will appear, and a large
"Start talking" button waits under the greeting until the first answer. With voice on, the
composer and the top bar give way to a voice dock at the bottom: the same face, a row of bars
over the width with the status line under it, and End voice on the right. The microphone pauses while the body picture is open,
and a line says when the room is too loud. Motion is short and stops under reduced motion.

## Sub-features

- `presence` exactly one `[data-testid="presence"]`, carrying `data-presence` (`resting`,
  `waiting`, `listening`, `thinking`, `speaking`, `held`, `done`), its `role="status"` line: at the top
  while typing (with the face, `[data-testid="assistant-face"]`, inside it), in `[data-testid="voice-dock"]` in voice mode
  (with the bars' canvas inside it and the face beside it). One face is on screen either way.
- `thinking` a typed turn shows `thinking` and a typing bubble (`role="img"`, named "Thinking…"
  or "Einen Moment…") until the reply arrives.
- `start-talking` `[data-testid="start-talking"]` before the first answer while voice is off.
- `voice-mode` the microphone button (`[data-testid="mic"]`) or Start talking turns voice on: the
  dock shows, no answer field, Send or microphone button. End voice ("End voice" / "Sprache
  beenden") brings the composer back; so does voice failing (the microphone button is then
  disabled and says voice isn't available).
- `voice` `main[data-voice]`: `off` with voice off, `quiet` with the microphone open and no voice,
  `voice` while the patient's voice passes the gate.
- `mic-paused` while the body sheet is open with voice on, `[data-testid="mic-paused"]` in the
  sheet and `held`, from about 2 s after the reply (the take-back window), at once when the
  patient opens it with "Show on body".
- `room-loud` `[data-testid="room-loud"]` above the dock when the gate says the room is too
  loud (live voice only).
- `reduced-motion` replies only fade (`animation-name: fade-in`), the call button's ring stops.

## How to get to it (user POV)

- `/c/demo`, Call, the phone number, the shown link: the intake opens with the greeting.

## Driving it with verify.ts

Preconditions: a ready run and a Gemini key (a few live turns). A new patient per run. No voice
session: the drive gives its pages a silent stand-in microphone (headless Chromium has none) and
holds every `POST /api/voice/token`, so the engine reports `listening` (and `speaking` for a reply)
but never opens a Gradium socket; the drive checks that no WebSocket other than Vite's opened.

- **Rest.** `startAsNewPatient(ctx)`; `resting`, `data-voice="off"`, Start talking, the face in
  the presence at the top.
- **Voice mode.** The microphone button: the dock, `waiting`, `data-voice="quiet"`, no composer
  (shot `dock-waiting`); End voice: the composer, `resting` at the top (shot `dock-ended`).
- **Thinking.** `page.route` holds `POST /api/intake/*/turn/stream` (the screen's turn) 2.5 s; type
  an answer; `thinking` and the typing bubble (shot `thinking`); after the reply `resting` and no
  Start talking (shot `reply`).
- **Dock states.** A body picture the first reply asked for is pinned first. A typed answer goes
  out, voice comes on while it is on its way: the dock thinks (shot `dock-thinking`). If that reply
  asks for the body picture, the dock shows `held` after the take-back window (shot `dock-held`),
  then a pin and Done give `speaking` (shot `dock-speaking`); otherwise `speaking` first, then
  "Show on body" gives `held`.
- **Voice fails.** The held token requests are aborted: the composer is back, the microphone
  button disabled (shot `voice-failed`).
- **Dark.** The `dark` class on `<html>`; shot `dark`.
- **Reduced motion.** `page.emulateMedia({ reducedMotion: "reduce" })`; the reply on screen now
  has `animation-name: fade-in` (it may sit behind the body picture sheet, so no new turn); on
  `/c/demo` the ring before the call button has none (shot `call-reduced-motion`).

## Gotchas

- `listening` with words, `room-loud`, `data-voice="voice"` and the bars moving with the patient's voice (strong) and the agent's speech (faint) need
  a microphone and a live Gradium session, which drives never open. They were checked with
  Chrome's fake microphone fed from WAV files (and, for the loud room, synthetic levels injected
  into the capture worklet) outside the drives; `voice/activity.test.ts` covers the loud-room and
  voiced timing.
- A held token request must be aborted, never continued: continued, a stale `start()` would open a
  session. Abort after End voice (the engine ignores a start it has moved past); aborted while the
  dock is up, voice turns `unavailable` for the rest of the page.
- Playwright matches role names by substring: "Start" also matches "Start talking"; use
  `exact: true`.
