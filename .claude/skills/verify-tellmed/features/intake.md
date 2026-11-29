# Conversation

The intake screen `/c/<slug>/intake/<id>`: the agent greets, the patient answers by typing (or by
voice), the agent asks follow-up questions, asks once for the body picture (a sheet with the body
pins and Done), then offers appointment times in the slot card. Booking finishes the intake and
the report is written in the background. A reload at any stage shows the right state.

## Sub-features

- `turns` typed answers become `[data-role="patient"]` bubbles, each followed by an agent bubble
  (the reply streams first in a `[data-streaming]` bubble, see [stream-reply](./stream-reply.md)).
- `body-asked` the sheet opens with `section[data-intake]`; Done sends "I marked the spot" (`marked: true`).
- `reload-mid` a reload shows every turn again.
- `reload-body` after a reload the sheet is closed and "Show on body" opens it; Done still answers
  (`facts.body_map` becomes `marked`).
- `reload-offered` a reload keeps the slot card.
- `body-closed` closing the sheet with × and no pin: the agent asks once more in one line, "Show
  on body" stays, no times; opening it again, a pin and Done answer it.
- `afternoon` after the offer the patient types a wish for times after 2 p.m.; the agent says
  "after 2 p.m." / "ab 14 Uhr" and the card reloads with only such slots. No intake question
  follows the offer.
- `chips` the card's Morning chip and "More times" reload it with morning slots, then later ones.
- `book-failed` a booking request lost in transit shows the retry view; retry brings the slots back.
- `lost-finish` with the browser's finish call aborted, the booking still completes the intake and
  the report is written; three more finish calls start no second report job.
- `reload-booked` after booking a reload shows the booked time, doctor and clinic's name, the
  closing line and no input.
- `expressive` the orb and status line (`[data-presence]`), the typing bubble, "Start talking",
  voice mode (the dock in place of the composer), the paused microphone and the loud-room line:
  see [expressive](./expressive.md). The
  handles this drive reads (`[data-role]`, the buttons) keep their meaning.

## How to get to it (user POV)

- `/c/demo`, Call, phone number, the link, on into the intake (see [entry](./entry.md)).

## Driving it with verify.ts

Preconditions: a ready run and a Gemini key (about fifteen live turns and one report per run). New
patient per run, so it can repeat.

- **Start.** `startAsNewPatient(ctx)`.
- **Mid.** One typed answer, reload, same bubble count. Shot `reload-mid`.
- **Body.** Answer until the sheet or "Show on body" appears, reload (the sheet is closed), press
  "Show on body". Shot `reload-body-asked`.
- **Close without a pin.** The × of the sheet; the re-ask line, the button, no card, `body_map`
  `reasked`. Shot `body-closed-no-pin`. Then the button again, tap the knee, Done: `marked`. Shots
  `body-asked`, `body-pinned`.
- **Offered.** Answer until the slot card appears (`facts.asked` then holds medicines and
  allergies), reload, the card has enabled slots. Shot `reload-offered`.
- **Afternoon.** Type `afternoonWish`; the slots change and every one starts at 14:00 or later in
  Berlin. Shot `afternoon-slots`. Then Morning and "More times" (shots `chip-morning`, `chip-more`).
- **Failed booking.** `page.route` aborts `/api/booking/book`; "Try again" appears (shot
  `book-failed`); unrouted, retry.
- **Booked.** Abort `/api/intake/*/finish`, book the first slot; the row turns `completed` and gets
  a summary; three parallel finishes leave `report_started_at` unchanged. Reload: the booked card
  with clinic and doctor, the closing line, no text box. Shot `reload-booked`.
  Row: intake `completed`.

## Gotchas

- The flow asks the questions in a fixed order and forces the body picture by the second patient
  turn; the drive answers each agent line by its topic (`answerTo` in `lib/patient.ts`).
- Live voice is not driven here (Gradium has two sessions per key); see
  [voice-turns](./voice-turns.md) for the server's half and [expressive](./expressive.md) for
  what the screen shows.
- After the re-ask, a reply that isn't Done (or a second close) counts as "can't show it"
  (`declined`); the [conversation](./conversation.md) drive's third patient answers on instead of
  pinning and gets there.
- The 112 page is its own drive: [emergency](./emergency.md).
