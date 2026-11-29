# Sessions and sign-in

A patient signs in by opening the link the clinic texts them: the link's token becomes their
session cookie and they land on their clinic's page. Clinic staff sign in with email and password
and sign out again. Both sessions are checked by the server on every protected route.

## Sub-features

- `patient-link` opening `/api/patient/link/<token>` sets the `tm_patient` cookie and lands on `/c/demo`.
- `patient-me` `/api/patient/me` names the signed-in patient; 401 before sign-in.
- `bad-link` an unknown or expired token answers 401 and sets nothing.
- `staff-login` the form at `/clinic` with the demo login starts a session (`tm_staff`, a `staff_sessions` row).
- `staff-wrong-password` a wrong password shows "Wrong email or password." and starts no session.
- `staff-logout` the Sign out button ends the session; the row is gone and `/api/clinic/me` answers 401.

## How to get to it (user POV)

- Patient: taps the link in the SMS (today shown on screen or printed by the seed; Vonage is off).
- Staff: opens `/clinic` by its address (no patient screen links to it) and signs in with the form.

## Driving it with verify.ts

Preconditions:

- A ready run; `verify.ts doctor` all PASS (its "seeded patient link signs in" check passed).

- **Signed out.** Fresh context. `ctx.api("/api/patient/me")` and `ctx.api("/api/clinic/me")`
  both answer 401.
- **Bad link.** `ctx.api("/api/patient/link/not-a-real-token")` answers 401.
- **Patient link.** `ctx.signInPatient("Sara Yilmaz")` opens the seeded link in the page. The URL
  ends `/c/demo`, the page shows an H1, `/api/patient/me` names Sara Yilmaz. Shot
  `patient-landed`.
- **Cookie and row.** `ctx.context.cookies()` has `tm_patient`, httpOnly, SameSite Lax.
  `patient_links` has a row for Sara Yilmaz (only the token's SHA-256 hash is stored).
- **Wrong password.** `ctx.signInStaff(email, "not-the-password", true)`: the form shows "Wrong
  email or password."; `/api/clinic/me` still answers 401. Shot `staff-wrong-password`.
- **Staff login.** `ctx.signInStaff()` fills `#clinic-email` and `#clinic-password` and submits;
  the form goes; `/api/clinic/me` names `staff@demo.tellmed.example`; `staff_sessions` gained
  exactly one row. Shot `clinic-signed-in`.
- **Staff sign-out.** `ctx.signOutStaff()` clicks "Sign out"; the form comes back;
  `/api/clinic/me` answers 401; `staff_sessions` is back to its count before login. Shot
  `clinic-signed-out`.

## Gotchas

- Seeded links last 24 hours from launch; the doctor fails after 23.5 h. Launch a new run.
- `/api/patient/link/<token>` must be opened on the web origin (through Vite's proxy), or the
  cookie is set for the API port and the app never sees it.
- The wrong-password line and the Sign out button are matched by their English or German copy,
  following `--lang`.
- A run has `DEMO_ACCOUNTS=true`, so the sign-in page also shows the floating "Demo" button. This
  drive uses the form; [clinic-portal](./clinic-portal.md) drives the switcher.
- Patients and staff in this schema are fictional and the schema is dropped at cleanup.
