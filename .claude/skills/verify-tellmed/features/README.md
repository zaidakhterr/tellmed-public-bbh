# TellMed verification map

This folder is the maintained source for verifying what a TellMed user can do. Read this index
before you drive the app, then use the matching feature file as the recipe. Each feature is two
files: `<feature>.md` (this map) and `<feature>.drive.ts` (the script `verify.ts drive <feature>`
runs). Drives are found by listing this folder, so adding one touches no other file.

## Baseline preconditions

- A run launched with `verify.ts launch` and `READY` from `verify.ts wait`; `verify.ts doctor`
  all PASS. Its schema `verify_<id>` holds the seed: clinic `demo` ("Lindenpark Clinic",
  English), staff `staff@demo.tellmed.example` (reception) plus an admin and one account per
  doctor, patients Lena Fischer and Tobias Wagner (completed
  intakes, English reports, pins, appointments two and three days ahead) and Sara Yilmaz (an open
  intake, `run.openIntakeId`), four doctors in three specialties.
- Never drive an instance this run did not start; never point a drive at `public` or `t<N>`.

## Driving conventions

- Each drive gets a fresh browser context (no cookies, `en-US` unless `--lang de`), 390×844.
- Sign in with `ctx.signInPatient(name)` and `ctx.signInStaff()`, never by setting cookies.
- Prefer route paths, ARIA roles and names, `aria-pressed`, `lang` and `data-*` handles over
  classes or position. Copy is English and German: match text only with the language fixed.
- Drives must pass in any order on the same run. A drive that writes rows (a pin, a booking)
  checks its own rows by id, not counts that another drive could change. A drive that uses up
  seed state (booking books the one open intake) runs once per launch and says so in Gotchas.
- No live voice session, no F13 request, no SMS.

## Proof and skip reporting

- A screenshot per user step (`ctx.shot`), the API answers in `state.json` (`ctx.record`), and
  the rows the action wrote, read back with `ctx.query`.
- If a precondition is missing (seed lacks it, a partner is not configured), the drive fails and
  names it; the feature file's Gotchas say why. Never weaken a journey to make it pass, and never
  report an entry point as verified through a different one.

## Feature entry contract

Each feature file starts with an H1 and one paragraph on the user-visible behaviour, then exactly
these H2 sections in order: `Sub-features` (short ids, one line each), `How to get to it (user
POV)`, `Driving it with verify.ts` (starting with `Preconditions:`, then bullets pairing a user
action with the drive step and the observable result), `Gotchas`.

## Features

Every feature here has its `<feature>.md` and `<feature>.drive.ts`.

- [Sessions and sign-in](./sign-in.md): the texted patient link, the staff form login and sign-out,
  and their rows.
- [Shell](./shell.md): the home call screen, the language switcher, no link to the clinic portal,
  not found.
- [Load fast](./load-fast.md): the first requests start with the page and are used once, Call
  into the intake shows no empty screen, an early answer is dropped by a sign-in.
- [Patient entry](./entry.md): Call on `/c/demo`, the phone number, the sign-in link shown on
  screen (no SMS), on into the intake; Call again when signed in.
- [Conversation](./intake.md): the intake screen with typed turns, reloads at every stage, the body
  picture sheet (closed without a pin, then pinned), a typed time wish, the card's chips, a failed
  booking, a lost finish call, the booked card.
- [Conversation order](./conversation.md): three scripted patients; no question twice, medicines
  and allergies before the times, no times before the body picture is marked or declined.
- [Patient basics](./basics.md): a new patient is asked name, date of birth, height and weight
  before the times; the same patient's next intake asks none of them.
- [Streamed reply](./stream-reply.md): the agent's bubble grows before its final answer lands on
  the same element, fixed lines at once, a dropped stream still saves the turn.
- [Emergency](./emergency.md): words that mean "call 112" replace the conversation with the fixed
  112 page; the intake is an emergency and offers no times.
- [Expressive screen](./expressive.md): the orb's states on a typed turn, "Start talking", voice
  mode's dock (waiting, thinking, held, speaking; End voice, voice failing)
  without a voice session, both themes, reduced motion.
- [Touch and motion](./touch.md): the body picture's sheet slides and is dragged shut by its
  handle, a press eases, text twice as large cuts nothing off, toasts follow the app's theme.
- [Voice turn-taking](./voice-turns.md): a spoken part sent with `continues: true` joins the last
  patient turn and takes back the reply; the pause rule itself is unit-tested.
- [Heard words stay in view](./hearing-scroll.md): in a long conversation the bubble of words
  heard so far stays above the voice dock as it grows, with a stand-in speech socket.
- [Microphone gate](./voice-gate.md): the near-field gate's switch on `/dev/voice`, remembered per
  browser; the gate itself is unit-tested.
- [Body pins](./pins.md): a tapped pin on the body picture, saved to `intake_pins`, back after a
  reload; no pen or Undo, a drag saves nothing; an older line still shown, read-only and zoomed
  for the clinic; Clear empties the side.
- [Body focus](./body-focus.md): the body picture opens zoomed on the place the patient named
  (`focus` from `GET /api/pins/:intakeId`), with a "Whole body" button and a start hint.
- [Body atlas](./atlas.md): `/dev/atlas`, stacked layers, one figure at a time, zoom to a part.
- [Booking](./booking.md): the slot card alone at `/dev/slots`, booking a slot, the
  `appointments` row (inside the conversation it is driven by `intake` and `journey`).
- [Clinic portal](./clinic-portal.md): staff sign-in form and the demo account switcher, the week
  calendar by doctor and role, a report with its transcript and body picture, the list, a
  doctor's account that reaches only its own appointments (404 for another doctor's, and its marks).
- [Clinic admin](./clinic-admin.md): Members and Settings for the admin; adding a member with a
  shown first password, 403 for reception and doctors, role change, removal ending the session,
  the self and last-admin rules, renaming the clinic and back.
- [Patient journey](./journey.md): the whole demo in one drive, phone number to the clinic's
  report, in English and German, with the rows.

## What no drive reaches

These need something a drive must not use; say so instead of reporting them verified.

- **Live voice** (a microphone and Gradium sessions, two per key): spoken turns and the pause
  rule in the browser, the words heard so far, barge-in, the agent's spoken replies, the orb's
  `listening` with words, the ring following the voice, the paused microphone over the body picture, the
  loud-room line. The pure parts are unit-tested (`voice/turns.test.ts`, `gate.test.ts`,
  `activity.test.ts`); the rest is checked by a person on `/dev/voice` and in a spoken intake.
- **A real phone**: echo while the agent speaks, audio starting from the call tap on iOS, the
  keyboard and safe areas, drawing with a finger. Drives run headless Chromium at phone size.
- **The texted link**: Vonage has no keys, so the link is read from the screen, and drives refuse
  to run once a text could go out.
- **The model's emergency check**: the `emergency` drive uses the phrase list; whether the model
  catches an emergency worded differently is not driven.
