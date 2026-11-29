# Clinic admin

A clinic's admin gets two more sidebar entries, Members and Settings. Members lists the clinic's
accounts; the admin adds one (the server makes a first password, shown once), changes a role (and a
doctor account's doctor) and removes one, which signs it out at once. The admin can't remove or
demote themselves, and the clinic keeps an admin. Settings holds the clinic's name, the language
of its reports, its phone and time zone, and shows the patient address `/c/<slug>`. Reception and
doctor accounts see neither entry and get 403 from the routes.

## Sub-features

- `admin-nav` Members (`a[href="/clinic/members"]`) and Settings (`a[href="/clinic/settings"]`) in the sidebar, only for `role` `admin`.
- `admin-members-list` `[data-testid="members"]`, one `[data-member=<id>]` row per account with `data-role` and `data-email`; `GET /api/clinic/members` answers `{ you, members, doctors }`.
- `admin-add` "Add member" (`add-member`, `add-member-dialog`): `#member-name`, `#member-email`, the native `role-select` (`#member-role`), `doctor-select` (`#member-doctor`) for a doctor or `no-free-doctor`; `add-member-submit`; the first password in `new-password` (`new-password-dialog`).
- `admin-role` a native `role-select` in each row saves on change (`PATCH /api/clinic/members/:id`), a toast confirms or says the refusal; Doctor shows the row's `doctor-select` (only while the role is being changed to Doctor) and saves once a doctor is picked. The signed-in admin's own `role-select` is disabled. Drive them with `selectOption`.
- `admin-remove` `remove-member` on a row, `remove-member-confirm`; a refusal shows in `[data-testid="refusal"]`.
- `admin-rules` 409 `email_taken` (same message for every email taken in the admin's own clinic), `doctor_taken`, `self`, `last_admin`; 404 for another clinic's member id. An email another clinic uses answers 201 like a new account and creates nothing.
- `admin-session` the role is read on every request: one kept session gets 403, then 200 after the role changes, then 401 after removal. A removed account's open calendar drops every patient and shows the sign-in form within one poll.
- `admin-forbidden` 403 for reception and doctors on every route; `/clinic/members` shows `admins-only`.
- `admin-settings` `settings-form`: `#settings-name`, `language-select`, `#settings-phone`, `timezone-select`, `patient-address`, `settings-save`; the sidebar's `clinic-name` and the call screen follow.

## How to get to it (user POV)

- Sign in at `/clinic` as the admin (the Demo switcher's "Katrin Vogel", or
  `admin@demo.tellmed.example` with the demo password) and open Members or Settings in the sidebar
  (in the Menu sheet on a phone).

## Driving it with verify.ts

Preconditions: a ready run (`DEMO_ACCOUNTS=true`, the seed's six accounts, the clinic "Lindenpark
Clinic"). Language-aware: it matches handles only, so it passes with and without `--lang de`.

- **Admin.** At 1280×900, the Demo switcher as the admin; Members and Settings in the sidebar; six
  accounts, `you` is the admin. Shots `members-wide`, `members-phone`.
- **Add.** A reception member with a unique `r11-<tag>@demo.tellmed.example`: 201, a
  `xxxx-xxxx-xxxx` password on screen; the row is `reception` in `demo` and `password_hash` is a
  scrypt hash that doesn't contain it. Shots `add-member-form`, `add-member-form-phone`, `added-password-wide`,
  `added-password-phone`. Before submitting, the dialog's role select set to Doctor shows
  `no-free-doctor` (every seeded doctor has an account; shot `add-member-doctor`), then back to
  reception.
- **Refused adds.** The same email in capitals and the seeded admin's email: 409 with the same
  message; Dr. Brandt's doctor again: 409 `doctor_taken`.
- **Member signs in.** Sign out, `ctx.signInStaff(email, password)` with the form; `/me` is the
  member. No Members or Settings link; all six admin calls answer 403; `/clinic/members` shows
  `admins-only`. Shots `member-sidebar`, `member-admins-only`. Its `tm_staff` cookie is kept.
- **Doctor.** The switcher as Dr. Brandt: 403 for members and settings.
- **Last admin.** As the admin, their own row's `role-select` is disabled and shows `admin`; Remove on their own row: 409 `last_admin`, shown in the dialog
  (shots `refused-removal-wide`, `refused-removal-phone`); demoting themselves too.
- **Refused change.** Two doctors inserted for the drive ("Dr. Test <tag>", "Dr. Gone <tag>").
  The member's `role-select` set to `doctor`: no `PATCH` is sent and the row's `doctor-select`
  shows "Pick a doctor" (shots `member-to-doctor-wide`, `member-to-doctor-phone`). "Dr. Gone" is
  deleted from the database while the page still offers it; picking it answers 409
  `doctor_unknown`, an error toast shows (shot `refused-role-change`), the row's select is back on
  `reception`, the doctor select is gone and the row is still `reception`.
- **Doctor link.** On a fresh page, Doctor and then "Dr. Test" in the row: one `PATCH`, 200;
  `role` doctor, `doctor_id` that doctor; the row's `doctor-select` is gone (a doctor account
  keeps its doctor) and `member-doctor` names the doctor, which a row named like its doctor
  (the seeded ones) doesn't show. Shot `member-doctor`.
- **Role.** The row's `role-select` set to `admin` (the doctor link goes to null, the doctor select
  goes): the row and the database say `admin`. Shot `member-promoted`. Now removing or demoting
  themselves answers 409 `self` and the admin row is unchanged.
- **Role per request.** Before the member is made an admin, its kept cookie gets 403 on
  `/api/clinic/members`; after, the same cookie gets 200 and `/me` says admin.
- **Other clinic.** A clinic and account inserted into the run's schema: `PATCH` and `DELETE` on its
  id answer 404, the row is unchanged and not listed. Adding a member with that account's email
  (in capitals) answers 201 with a password and the member as sent, but the email still belongs
  only to the other clinic and the list is unchanged.
- **Remove.** Before it, a second browser context with the member's kept cookie opens `/clinic`
  at 1280×900 and reads a patient's name from a calendar block. The member removed through the
  dialog: the row and its `staff_sessions` are gone and the kept cookie answers 401 on
  `/api/clinic/me`; within 8 s the second page shows `#clinic-email`, no `[data-appointment]` and
  not that name (`revoked-calendar.png`). Shots `remove-confirm`, `member-removed`.
- **Settings.** The patient address ends in `/c/demo`; the name gets ` <tag>` appended and saved:
  the sidebar and the `clinics` row show it, `/c/demo` shows it; a zone off the list and a phone of
  five digits answer 400. Shots `settings-wide`, `settings-phone`, `settings-renamed`,
  `call-screen-renamed`. Then the form renames it back and the drive reads the seeded name again.

## Gotchas

- The drive restores what it changed: the member is removed, its doctors deleted (and deleted in a `finally` if a step
  failed) and the clinic's settings are written back, because `clinic-portal` counts six accounts
  and other drives read the seeded name.
- The other clinic it inserts stays in the run's schema, like `clinic-portal`'s.
- A seed re-run doesn't reset the clinic's name or language; it does reset the seeded accounts'
  roles and bring back a removed one, and it fails while another account uses a seeded email.
