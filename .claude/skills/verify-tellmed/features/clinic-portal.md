# Clinic portal

Clinic staff sign in at `/clinic` (with the form, or with the floating "Demo" switcher when the
server has `DEMO_ACCOUNTS=true`) and land on a week calendar: days as columns, the opening hours
as rows in the clinic's time zone, one block per appointment coloured by doctor, one day at a
time on a phone. A doctor's account sees only their own appointments (the server's rule,
`apps/server/src/clinic/access.ts`), with no doctor chips; reception and admin see every doctor
and filter with the chips. A block opens the appointment: the patient, the time and doctor, the body picture
with the patient's marks, the report and the transcript. "Appointments" in the sidebar (the menu
on a phone) is the upcoming list by day.

## Sub-features

- `portal-sign-in` the form at `/clinic` (`#clinic-email`, `#clinic-password`) starts a staff session.
- `portal-demo-switcher` the "Demo" button (`data-testid="demo-switcher"`) lists the demo clinic's accounts (`[data-account]`, `data-role`) and signs in as one with no password; absent unless `DEMO_ACCOUNTS=true`.
- `portal-calendar` the week (`[data-testid="calendar-day"]` per day, `[data-appointment]` blocks with `data-doctor`), previous/next week, the doctor chips (`button[data-doctor]`, `aria-pressed`).
- `portal-roles` a doctor's account gets only that doctor's appointments, no chips; reception and admin open on "All doctors". Every account change (the switcher, the form) starts that account's own view, and the switcher's toast (`[data-sonner-toast]`) names the account and role.
- `portal-sidebar` the sidebar's blocks (clinic name, navigation, language switch `[data-testid="sidebar-language"]`, account card) share one left and one right edge; EN and DE are equal halves.
- `portal-report` one appointment: H2 with the patient's name, the "Where it hurts" region, the report.
- `portal-transcript` the Transcript tab shows the turns, in the language they were spoken in, under one line naming it (`[data-testid="transcript-language"]`): "As spoken, in English." for the seeded one, "As spoken, in German." for a German intake the drive makes itself.
- `portal-transcript-scroll` a long transcript scrolls inside its box (`[data-testid="transcript-scroll"]`, a region "Conversation", a Tab stop, `data-more-above`/`data-more-below` fade its edges): from 1024 px the appointment page is exactly as tall as the window and only the open tab's panel (and the body column) scroll; below that the page scrolls and the box is capped at 70% of the screen. The calendar and the list still scroll as a page.
- `portal-list` `/clinic/appointments`: upcoming appointments, one link each (`/clinic/appointments/<id>`).
- `portal-sign-out` Sign out (in the sidebar; in the menu sheet on a phone) ends the session.
- `portal-doctor-access` a doctor's account (Dr. Demir): only her blocks, list rows, `/doctors`, `/calendar` and `/appointments` rows, no chips; another doctor's appointment and its intake's `/api/pins` answer 404 (the page shows `[data-testid="appointment-not-found"]`), and no report job starts; reception gets 200 for the same ids.
- `portal-other-clinic` another clinic's staff gets 404 for this clinic's appointment and no demo sign-in.
- `portal-crowded` (no drive) a block shows what its width has room for (time and patient; time over patient; time alone, the name stays in the DOM and the label), a day keeps 2.75rem a lane and the grid scrolls sideways inside its card; the week shows from 1024 px, one day below; doctors 7 to 12 have a ring dot and dashed blocks.
- `portal-steady` (no drive) a week change keeps the grid (`aria-busy`, no skeleton) and "No appointments" is a pill over it (`[data-testid="calendar-empty"]`).
- `portal-keyboard` (no drive) the first Tab stop is "Skip to content" (`[data-testid="skip-to-content"]`, to `main#clinic-content`); the arrow keys switch Report and Transcript; an empty report is one line (`[data-testid="report-empty"]`).

## How to get to it (user POV)

- Open `/clinic` directly. Sign in with the demo login, or press the floating "Demo" button (bottom
  left on a phone, bottom right on a wide screen) and pick an account.

## Driving it with verify.ts

Preconditions:

- A ready run. `verify.ts` starts the run's server with `DEMO_ACCOUNTS=true`. The seed gives the
  clinic six accounts (reception, admin, one per doctor) and a full practice's calendar around
  the seed day (about 18 to 26 appointments a weekday); Emilia Schulz's (Dr. Brandt, 10:20,
  completed intake) is always on the seed day.

- **Sign in.** `ctx.signInStaff()` fills the form; `/api/clinic/me` is reception; the calendar
  shows. Shot `calendar-phone`.
- **Switcher.** Press "Demo": six accounts listed, `/api/clinic/demo-accounts` answers 200. Shot
  `switcher-open`.
- **Doctor.** From reception, pick Dr. Miriam Brandt; `/api/clinic/me` has her `doctorId`, a
  toast and the account card name her. At 1280×900 there are no doctor chips and the blocks on
  screen are exactly her appointments of this week (read back from `appointments`). Shot
  `doctor-week`.
- **Sidebar.** At 1280×900 the clinic block, the navigation links, the language switch and the
  account card have the same left and right edges; EN and DE are the same width.
- **Reception.** Pick "Lindenpark Reception": "All doctors" pressed, one block per appointment of
  the week, more than one doctor; Dr. Brandt's blocks have the same colour (`--doctor-3`) as in
  her own account. Shot `reception-week`. Then the list at 1280×900 with the chips, more than one
  doctor. Shot `reception-list-wide`.
- **Report.** Back at 390×844, today's Emilia Schulz block opens `/clinic/appointments/<id>`:
  H2 "Emilia Schulz", "Sore throat when swallowing", the region "Where it hurts". Shots
  `reception-today`, `report`; the Transcript tab with "As spoken, in English.", shot
  `transcript`.
- **German transcript.** The drive adds a completed German intake (two turns) with an appointment
  40 days ahead for Emilia Schulz by SQL, opens it, and the Transcript tab says "As spoken, in
  German." in the English portal. Shot `transcript-german`. Both rows are deleted again in the
  same step (the list and the week are counted later).
- **Long transcript.** The drive adds 60 turns (text starting "Filler line") to Emilia Schulz's
  intake in the run's schema. At 1280×800 with the Transcript tab open: the document is as tall
  as the window, the box scrolls (its `scrollHeight` over its `clientHeight`), opens at the top
  faded below, is a labelled Tab stop, sits under the language line, and the body column ends in
  the window, faded below exactly when it has more. Scrolled to its end the last line ("Filler
  line 60", so the turns are in order) is inside the box, the page has not moved and the box is
  faded above only; the Report tab fits the window too, and Transcript again opens at the top.
  Shot `transcript-wide`. At 390×844 the page scrolls and the box is at most 70% of the screen
  and scrolls. Shot `transcript-phone`. Then at 1280×500 the calendar and the list (from the
  sidebar) carry no `data-clinic-fill` and scroll as a page. The added turns are deleted again.
- **List.** Menu, "Appointments": Lena Fischer and Tobias Wagner rows. Shot `appointments`.
- **Dr. Demir.** Switch to her account (looked up by `demir@`). On a phone the calendar (on the first
  day of the week with one of hers, so a block shows) and the list: no chips, the rows are exactly her upcoming appointments. Shots `demir-calendar-phone`,
  `demir-list-phone`. At 1280×900 the list and the week, only her blocks, in reception's colour.
  Shots `demir-list-wide`, `demir-week`. Her API: `/doctors` holds only her, `/calendar` and
  `/appointments` only her rows, `hours` weekdays only.
- **Refusals.** The drive makes Emilia Schulz's report look stuck (report null, completed five
  minutes ago), then as Dr. Demir: that appointment 404 ("appointment not found"), its intake's
  `/api/pins` GET and PUT 404, the open intake's (no appointment) 404; her own appointment 200
  with its report, her own intake's marks 200, PUT 403; `report_started_at` stays null. The
  report is put back. At 390×844 the address shows "not found". Shot `demir-not-found`. Then as
  reception the same appointment (with report) and marks answer 200; a fresh intake with no
  appointment answers 404 on `/api/pins` (staff reach an intake only through an appointment).
- **Sign out.** `ctx.signOutStaff()` (opens the menu first on a phone); `/api/clinic/me` 401.
- **Other clinic.** The drive inserts a clinic and a staff account into the run's schema, signs
  in through `POST /api/clinic/login`: a demo appointment answers 404, the list is empty, and
  `demo-login` with that account's id answers 404.

## Gotchas

- The seed's report values and transcripts are English (the seed's clinic language); the portal's
  labels follow the browser language. The drive matches English labels; don't run it with `--lang de`.
- The calendar shows the week of today in the clinic's zone; the booking and journey drives use
  the list (`/clinic/appointments`), because a booked day can fall in another week.
- With `DEMO_ACCOUNTS` unset both demo routes answer 404 and the button is absent; a unit test
  (`apps/server/src/clinic/demo.test.ts`) covers that, since every run here has it on.
- The seed is kind data (four doctors, short names). The crowded cases need rows of their own:
  12 doctors, eight appointments at one time, a 60-character clinic name, an empty report, 30
  accounts. Make them in a task schema or the run's own schema, never in `public`, and look at
  390, 768, 1280 and 1920 px.
- The drive's week checks run at 1280×900; under 1024 px the calendar shows one day.
- The other-clinic step leaves one extra clinic and staff row in the run's schema; cleanup drops
  the schema.
