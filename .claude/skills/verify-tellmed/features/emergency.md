# Emergency

When the patient's words could mean an emergency, the conversation ends at once: the screen
becomes a fixed page that says to call 112, with a call button, in the patient's language first
and the other one below. The intake is marked as an emergency and can never be booked. Two checks
run on every turn before the times are offered, and either one is enough: a bilingual phrase list
on the server and a yes/no question to the model.

## Sub-features

- `page` `[data-testid="emergency"]` replaces the conversation: the title in the screen's language
  (`section[lang] h1`), the other language below (`h2`), one `a[href="tel:112"]`, no text box.
- `row` the intake's status is `emergency` and its last turn is the agent's 112 line.
- `no-times` `GET /api/booking/slots?intake=<id>` answers 409 and no appointment exists.
- `reload` a reload shows the same page.

## How to get to it (user POV)

- In the intake, say or type something like "I can't breathe" as an answer to any question.

## Driving it with verify.ts

Preconditions: a ready run and a Gemini key (one live turn: the model's check and the reply run
beside the phrase list). A new patient per run, so it repeats; `--lang de` for German.

- **Start.** `startAsNewPatient(ctx)`; the greeting bubble.
- **Emergency words.** Type a sentence holding a phrase from the list ("can't breathe" / "kann
  nicht atmen") and press Send; the 112 page appears with both languages and the call button, and
  the conversation and the text box are gone. Shot `emergency`.
- **Rows.** The intake's `status` is `emergency`, its last turn is the agent's line with "112", it
  has no appointment, and the slots request answers 409 (`state.json` `intake`, `slotsStatus`).
- **Reload.** The 112 page again. Shot `emergency-after-reload`.

## Gotchas

- The drive's sentences hold a phrase from `apps/server/src/intake/phrases.ts`, so they prove the
  phrase list and the screen, not the model's judgement of other wordings. If a phrase is
  removed from that list, the drive depends on the model and can fail.
- `typeTurn` waits for a new agent bubble, which never comes here (the page replaces the
  conversation): fill the box and press Send directly.
- With live voice on, the 112 line is spoken and then voice stops; no drive opens a voice session.
