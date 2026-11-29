# Patient journey

The whole demo in one go, at phone size: a new patient enters a phone number on `/c/demo`, follows
the shown link (which goes on into the intake), answers the agent by typing, marks the knee on the body picture,
books an offered time and sees the confirmation; `/c/demo` then lists the appointment. Staff sign
in to `/clinic` and open it: the pins on the body picture, the report (written a few seconds after
booking), the summary and the transcript.

## Sub-features

- `journey-entry` Call, phone, shown link, on into the intake.
- `journey-conversation` greeting, typed answers, the body-picture question with one pin and Done.
- `journey-booking` the slot card, a booked time, the confirmation, the appointment on `/c/demo`.
- `journey-clinic` the appointment in the clinic list and its page; "report is being written" until
  the report lands, then the report grid; the transcript tab.
- `journey-basics` the new patient is asked name, date of birth, height and weight after the
  medical questions; the clinic page shows the name, and the phone, age, height and weight under it.
- `journey-rows` patient with this phone, intake `completed`, turns by both roles, one pin, one
  booked appointment, a report with every fixed key, a summary, and the basics on the patient row
  ("Anna Weber", 1990-03-12, 180 cm, 78 kg).

## How to get to it (user POV)

- `/c/demo` on a phone; then `/clinic` with the demo staff login.

## Driving it with verify.ts

Preconditions: a ready run and a Gemini key (about fourteen live turns and one report per run). A new
patient per run, so it repeats on the same launch; run it with `--lang de` for German.

- **1.** `startAsNewPatient(ctx)`. Shots `entry-phone`, `entry-link`, `intake-start-talking`.
- **2.** Greeting (shot `greeting`), then `converse`: each agent line answered by its topic until
  the slot card appears; no topic may come twice.
- **3.** When the sheet opens: tap the knee, wait for `saved`, Done is inside 844 px, press it.
  Shots `body-asked`, `body-pinned`.
- **Clinic tab.** Before booking, a second tab signs the staff member in on `/clinic`.
- **4.** Type `afternoonWish`; the agent says what it shows and every slot is from 14:00 (shot
  `times-afternoon`); book the first; `[data-booked]` and the booked note. Shots `times-offered`,
  `booked`. The clinic tab shows the new appointment without a reload
  (`clinic-tab-refreshed.png`).
  `/c/demo` shows "Your appointments". Shot `entry-appointments`.
- **5.** `/clinic` (signed in from the tab), the appointment's link (shot `clinic-list`), its page with a pin; if
  the report is not written yet, `[data-testid="report-pending"]` (shot `clinic-report-pending`)
  until it goes; shots `clinic-appointment`, `clinic-transcript`. Shot `clinic-patient` shows the
  header; the detail API's `patientName` is "Anna Weber", its `phone` the drive's number.
- **Rows.** As in `journey-rows`, all recorded in `state.json`.

## Gotchas

- The agent's wording varies; `topicOf` in `lib/patient.ts` maps it to a question by keywords.
- The report takes 5 to 15 s; the clinic step waits up to 90 s for it.
- The drive posts a made-up phone number, so it stops before that step when `/api/health` shows
  Vonage as configured: it never sends an SMS.
