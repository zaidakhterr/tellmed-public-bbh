# Streamed reply

The agent's reply appears while it is made. After a typed (or spoken) turn the typing bubble gives
way to the reply's first words, which grow until the final answer lands on the same bubble; fixed
lines (the body picture from the second turn, the first basics question, the offer) show at once.
Only the final answer is spoken. A stream the browser drops still leaves the turn saved.

## Sub-features

- `growing` a `[data-streaming]` bubble (no `data-role`) shows the reply before its final answer.
- `in-place` the final answer lands on that same element: `data-role="agent"`, no
  `data-streaming`, no remount.
- `fixed-at-once` the offer line shows within 500 ms of sending (about 50 ms), its final later.
- `dropped` a stream aborted after its first event: the reload shows the saved reply, the rows hold
  greeting, patient turn and reply, and the reply's flag (`body_map` or `asked`) is saved with it.

## How to get to it (user POV)

- `/c/demo`, Call, the phone number, the shown link; type an answer and watch the agent's bubble.

## Driving it with verify.ts

Preconditions: a ready run and a Gemini key (about thirteen live turns). Two new patients per run.

- **Dropped.** `startAsNewPatient(ctx)`; in the page, `fetch` `POST /api/intake/<id>/turn/stream`
  with the complaint, read one chunk (`{"type":"text"…`, `application/x-ndjson`), abort; reload.
  Rows: `agent, patient, agent`; the last bubble is the saved reply. Shot `dropped-reloaded`.
- **Growing, in place, fixed at once.** Cookies cleared, a second new patient; a MutationObserver
  in the page (`watchReplies`) times each reply from its patient bubble: first `[data-streaming]`
  text, final `[data-role="agent"]`, and whether both are the same element. `converse` answers
  until the times. Expected: at least half the replies streamed (in practice all), every one in
  place and before its final, the offer line under 500 ms, no `[data-streaming]` left. Shots
  `streaming` (a provisional bubble on screen) and `offered`. `state.json` `replies` holds every
  timing and `replaced` how many streamed lines differed from their final.

## Gotchas

- The model's line streams only when its `asking` is the question due; when the patient answered
  two things at once it may stream nothing and the final brings the fixed question. That is
  correct, and why the drive asks for half, not all.
- The thinking orb stays on `thinking` until the final answer (speech starts there), so a bubble
  can be on screen while the orb still thinks.
- Times are from the page's clock, through Vite; they vary with Gemini by about ±0.2 s.
