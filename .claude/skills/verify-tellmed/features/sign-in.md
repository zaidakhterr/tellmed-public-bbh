# Sessions and sign-in

A patient signs in by opening the link the clinic texts them (good for 30 minutes, more than once)
and pressing Continue on the page it opens, which names the clinic and the phone's last two digits
(a GET of the link alone signs nobody in): Continue starts a session of its own (90 days, renewed
with use) and they land on their clinic's page,
which shows their details and Sign out. An expired link lands there with a line saying so. Clinic staff sign in with email and password
and sign out again. Both sessions are checked by the server on every protected route.

## Sub-features

- `patient-link` opening `/api/patient/link/<token>` goes to `/c/demo/sign-in#<token>`; Continue sets the `tm_patient` cookie (a session token, not the link's) and lands on `/c/demo`.
- `link-get` a GET of the link sets no cookie and creates no `patient_sessions` row; `/link/open` refuses text/plain and form bodies (400).
- `sign-in-page` the page shows "··<last two digits>" and nothing more of the number, takes the token out of the address, and its Continue is 48 px.
- `live-links` a patient gets at most five live links: the sixth `/start` makes none.
- `patient-session` a `patient_sessions` row ending in 90 days; a use over a day after the last renewal pushes it out again.
- `patient-details` the call screen's "Your details" card names the patient and the age from the date of birth.
- `patient-logout` Sign out deletes the row; `/api/patient/me` answers 401, also with the old cookie value.
- `link-expiry` a link from `/start` is good for 30 minutes and signs in twice; expired, peek and open say `expired`, the sign-in page goes to `/c/demo?link=expired` and the screen shows `link-expired`. A link token as the cookie does not sign in.
- `patient-me` `/api/patient/me` names the signed-in patient; 401 before sign-in.
- `bad-link` an unknown token answers 401 and sets nothing; peek says `unknown`.
- `staff-login` the form at `/clinic` with the demo login starts a session (`tm_staff`, a `staff_sessions` row).
- `staff-wrong-password` a wrong password shows "Wrong email or password." and starts no session.
- `staff-logout` the Sign out button ends the session; the row is gone and `/api/clinic/me` answers 401.

## How to get to it (user POV)

- Patient: taps the link in the SMS (today shown on screen or printed by the seed; Vonage is off).
- Staff: opens `/clinic` by its address (no patient screen links to it) and signs in with the form.

## Driving it with verify.ts

Preconditions:

- A ready run; `verify.ts doctor` all PASS (its "seeded patient link goes to the sign-in page" check passed).

- **Signed out.** Fresh context. `ctx.api("/api/patient/me")` and `ctx.api("/api/clinic/me")`
  both answer 401.
- **Bad link.** `ctx.api("/api/patient/link/not-a-real-token")` answers 401.
- **Patient link.** `ctx.signInPatient("Sara Yilmaz")` opens the seeded link in the page and
  presses Continue on the sign-in page (`continueSignIn` in `lib/browser.ts`). The URL
  ends `/c/demo`, the page shows an H1, `/api/patient/me` names Sara Yilmaz. Shot
  `patient-landed`.
- **Cookie and row.** `ctx.context.cookies()` has `tm_patient`, httpOnly, SameSite Lax, 90 days,
  and its value is not the link's token. `patient_sessions` has a row for Sara Yilmaz ending in
  90 days.
- **Details.** `[data-testid="your-details"]` shows `detail-name` (Sara Yilmaz), `detail-age` (the
  age by SQL from her date of birth in the clinic's zone), `detail-date-of-birth` and `sign-out`.
  Shot `details-card`. A reload keeps her signed in.
- **Renewal.** SQL sets `last_seen_at` two days back and the end ten days out; `/api/patient/me`
  answers 200 with `set-cookie`, and the row ends in 90 days again.
- **Sign out.** Click `sign-out`: the card goes, the call button stays, `/api/patient/me` answers
  401, the row is gone, a reload is still signed out, and the saved cookie value replayed answers
  401. Shot `signed-out`.
- **A GET signs nobody in.** A link from `POST /api/patient/start` (refused when Vonage has keys)
  is stored for 30 minutes; two GETs answer 302 to `/c/demo/sign-in#<token>` with no cookie,
  `/api/patient/me` stays 401 and the number has no `patient_sessions` row. `/link/open` with a
  text/plain or form body answers 400, no cookie.
- **Sign-in page.** The page shows `[data-testid="sign-in-question"]` with `··<last two digits>`,
  no `#` in the address, Continue (`sign-in-continue`) 48 px tall. Shot `sign-in-page`. Continue
  lands on `/c/demo` signed in, one session row. With cookies cleared the same link signs in
  again; its token as the cookie answers 401.
- **Link expiry.** SQL ages it (in the run's own schema); peek and open answer `expired` (no
  digits, no cookie); opened in the page it ends on `/c/demo` showing
  `[data-testid="link-expired"]` with the marker gone from the address. Shot `link-expired`.
- **Five live links.** Six more starts for the number: five get a link, the sixth none; five live
  rows.
- **Wrong password.** `ctx.signInStaff(email, "not-the-password", true)`: the form shows "Wrong
  email or password."; `/api/clinic/me` still answers 401. Shot `staff-wrong-password`.
- **Staff login.** `ctx.signInStaff()` fills `#clinic-email` and `#clinic-password` and submits;
  the form goes; `/api/clinic/me` names `staff@demo.tellmed.example`; `staff_sessions` gained
  exactly one row. Shot `clinic-signed-in`.
- **Staff sign-out.** `ctx.signOutStaff()` clicks "Sign out"; the form comes back;
  `/api/clinic/me` answers 401; `staff_sessions` is back to its count before login. Shot
  `clinic-signed-out`.

## Gotchas

- Seeded links last 24 hours from launch (the seed asks for 24 hours; a texted link lasts 30 minutes); the doctor fails after 23.5 h. Launch a new run.
- `/api/patient/link/<token>` must be opened on the web origin (through Vite's proxy), or the
  cookie is set for the API port and the app never sees it.
- The wrong-password line and the Sign out button are matched by their English or German copy,
  following `--lang`.
- A run has `DEMO_ACCOUNTS=true`, so the sign-in page also shows the floating "Demo" button. This
  drive uses the form; [clinic-portal](./clinic-portal.md) drives the switcher.
- Patients and staff in this schema are fictional and the schema is dropped at cleanup.
