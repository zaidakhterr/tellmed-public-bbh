# Patient entry

A patient opens the clinic's call screen (`/c/demo`, or `/` for the demo clinic) and presses "Call
TellMed". Signed out, the button gives way to a phone number field and then a sign-in link; with
no SMS keys the link is shown on screen ("Open my link"). Following it and pressing Continue on the sign-in page signs the patient in and,
because they had pressed Call, goes straight on into their intake (the open one, or a new one),
where the greeting waits with a large "Start talking" button. Signed in, Call opens the same
intake at once.

## Sub-features

- `phone-check` a number without a country code is refused on screen (`#phone[aria-invalid]`).
- `link-shown` `POST /api/patient/start` answers the link; the page shows it as `a[href^="/api/patient/link/"]`.
- `link-sign-in` the link opens the sign-in page; Continue sets the patient cookie and lands on `/c/demo`, which goes on into the
  intake (a session marker set when the link was tapped); a bare link visit stays on `/c/demo`.
- `start-talking` the new intake shows the greeting and `[data-testid="start-talking"]`.
- `call-again` signed in, Call (`POST /api/patient/intake`) returns the same open intake.

## How to get to it (user POV)

- Open `/c/demo` (in real life, the clinic's own link) or `/`, press "Call TellMed", type the
  number, press "Text me a link", then "Open my link", then Continue.

## Driving it with verify.ts

Preconditions: a ready run. The drive makes a new patient with a made-up number (`lib/patient.ts`
`fakePhone()`), so it needs no seed state and can run any number of times.

- **Wrong number.** Call, fill `0151 123`, submit; `#phone[aria-invalid="true"]`. Shot
  `phone-invalid`.
- **Call, number, link.** `startAsNewPatient(ctx)`: Call, number, the shown link, Continue, on into the
  intake with "Start talking". Shots `entry-phone`, `entry-link`, `intake-start-talking`; the
  intake id is recorded.
- **Greeting.** The first `[data-role="agent"]` bubble appears. Shot `intake-greeting`.
- **Voice token.** `POST /api/voice/token` answers 200 for the signed-in patient (mints a token,
  opens no Gradium session).
- **Rows.** `/api/patient/me` 200; the intake belongs to a `demo` patient with this phone and is
  `open`.
- **Again.** Back on `/c/demo` (shot `entry-signed-in`), Call lands on the same intake id. The
  drive's browser has no microphone, so the voice the call starts fails at once and no Gradium
  session opens.

## Gotchas

- The Base UI button renders the link with role `button`: select it by its `href`, not by role.
- Each run adds one patient to the run's schema; nothing is cleaned until the schema is dropped.
- The drive posts a made-up phone number, so it stops before that step when `/api/health` shows
  Vonage as configured: it never sends an SMS.
