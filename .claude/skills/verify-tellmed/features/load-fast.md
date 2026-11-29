# Load fast

The call screen is the first script; the intake, the clinic portal and the dev pages are chunks
of their own. `index.html` starts the first screen's requests before that script has arrived, and
the API client uses each answer once. A patient or staff member sees no difference except speed:
the call screen comes up with the clinic's name already in it, a screen whose script is still
loading leaves the current one in place, and nothing an early request answered is shown after a
sign-in changed it.

## Sub-features

- `early-requests` on `/` and `/c/<slug>` the clinic, `me` and the appointments are requested by
  `index.html`; on `/clinic` `me` and the doctors. The client takes each once.
- `early-signed-in` signed in, the early answers fill the greeting and the appointment list.
- `no-empty-screen` Call into the intake: every frame shows the call screen or the intake.
- `fresh-after-sign-in` an early 401 on `/clinic` is dropped by the sign-in; the calendar loads.

## How to get to it (user POV)

- Open `/` (or `/c/demo`) on a phone, signed out or signed in, and press Call.
- Open `/clinic` and sign in at once.

## Driving it with verify.ts

Preconditions:

- A ready run. The drive opens Sara Yilmaz's open intake (no turn is sent) and signs the demo
  staff member in. The voice token request is aborted, so no voice session opens.

- **Signed out.** `ctx.go("/")`; the call button is enabled; each of
  `/api/patient/clinic/demo`, `/api/patient/me`, `/api/patient/appointments` went out once or
  twice (see Gotchas) and `window.tellmedEarly` is empty. Shot `call-signed-out`.
- **Signed in.** `ctx.signInPatient("Lena Fischer")`; her name shows and `main section li` has as
  many rows as `/api/patient/appointments` answers. Shot `call-signed-in`.
- **Call.** As Sara Yilmaz, a frame recorder starts, `[data-testid="call"]` is clicked, the
  intake's first turn appears; no recorded frame is empty (`framesIntoIntake` in `state.json`).
  Shot `intake-after-call`.
- **Clinic.** `ctx.signInStaff()` (opens `/clinic`, fills the form at once);
  `[data-testid="week-title"]` appears, `/api/clinic/doctors` was requested at least twice (the
  early 401 and the real one) and `window.tellmedEarly` is empty. Shot `clinic-calendar`.

## Gotchas

- The run is Vite's dev server: modules are not bundled and React's StrictMode runs effects
  twice, so each first request goes out twice here (the early one, then a new one) and once in a
  production build. The chunks, the preload by address, the precompressed files and the cache
  headers exist only in a build (`pnpm build && pnpm start`) and are not reached by this drive;
  `AGENTS.md` ("Loading") lists them.
- English only (it matches no copy, but run it once per launch like the others).
