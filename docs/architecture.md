# Architecture

One page on how TellMed fits together. `AGENTS.md` at the root is the full reference; this page
names the files to open for each part.

## The parts

```mermaid
flowchart LR
  subgraph Browser["Browser (React, Vite build)"]
    P["Patient portal<br/>/ and /c/:clinic"]
    C["Clinic portal<br/>/clinic"]
    V["Voice engine<br/>turn rule, microphone gate"]
  end

  subgraph Server["One Node process (Hono, behind Aikido Zen)"]
    R["Routes /api/*<br/>patient, intake, voice, pins, booking, clinic"]
    E["Intake engine<br/>question order, emergency checks, report job"]
    S["Static files<br/>the built web app"]
  end

  DB[("Postgres<br/>ClickHouse managed")]
  G["Gemini<br/>through the Vercel AI SDK"]
  GR["Gradium<br/>speech to text, text to speech"]
  VO["Vonage SMS"]
  F["F13 Espresso"]
  D["f13-diagram/<br/>saved SVG layers"]

  P -->|"HTTPS, cookie session"| R
  C -->|"HTTPS, cookie session"| R
  R --> E
  R --> DB
  E --> DB
  E -->|"reply, facts, report"| G
  R -->|"short-lived token"| GR
  V <-->|"realtime audio and words"| GR
  R -.->|"sign-in link, when keys are set"| VO
  F -.->|"drawn once, ahead of time"| D
  D -.->|"bundled at build"| P
```

- **One repository, three packages** (pnpm workspaces): `apps/server` (Hono on Node 24, which runs
  the TypeScript directly), `apps/web` (React, Vite, Tailwind) and `packages/partners` (one small
  client per partner API, each created on first use).
- **One process in production.** After `pnpm build` the server serves the web app's files and
  `index.html` for every non-`/api` path, so one port carries everything
  (`apps/server/src/index.ts`). In development Vite serves the web app and proxies `/api`.
- **Typed end to end.** `apps/server/src/app.ts` mounts each area's routes in one chained
  expression and exports its type; `apps/web/src/api.ts` builds a Hono client from that type, so
  a changed route or payload fails the web app's typecheck.
- **A partner without keys is switched off, not broken.** `packages/partners/src/env.ts` holds
  each partner's variables; a call without them throws `PartnerNotConfigured`, which the server
  answers as 503. `GET /api/health` lists which partners are on.
- **Two languages.** Every screen has English and German strings (`apps/web/src/i18n/`, no
  library; a key missing in one language fails typecheck). The assistant answers in the language
  the patient's screen is set to; reports are written in the clinic's language.

Each feature area owns its files:

| Area               | Server                                  | Web                                     |
| ------------------ | --------------------------------------- | --------------------------------------- |
| Database, sessions | `apps/server/src/db/`, `src/session.ts` | –                                       |
| Patient entry      | `routes/patient.ts`                     | `patient/Entry.tsx`                     |
| Conversation       | `routes/intake.ts`, `intake/`           | `patient/Intake.tsx`, `patient/intake/` |
| Voice              | `routes/voice.ts`                       | `voice/`                                |
| Body picture       | `routes/pins.ts`, `pins/`               | `patient/BodyPins.tsx`, `atlas/`        |
| Booking            | `routes/booking.ts`, `booking/`         | `patient/SlotCard.tsx`                  |
| Clinic portal      | `routes/clinic.ts`, `clinic/`           | `clinic/`                               |

## Data model

Plain SQL migrations in `apps/server/src/db/migrations/`, applied in name order by
`pnpm db:migrate`. No ORM: every query goes through `withSql` from `packages/partners`.

```mermaid
erDiagram
  clinics ||--o{ staff : employs
  clinics ||--o{ doctors : has
  clinics ||--o{ specialties : offers
  clinics ||--o{ patients : registers
  staff ||--o{ staff_sessions : "signed in as"
  doctors |o--o| staff : "doctor account"
  doctors ||--o{ doctor_specialties : covers
  specialties ||--o{ doctor_specialties : "covered by"
  doctors ||--o{ doctor_hours : works
  patients ||--o{ patient_links : "signs in with"
  patients ||--o{ patient_sessions : "signed in as"
  patients ||--o{ intakes : starts
  intakes ||--o{ intake_turns : "is said in"
  intakes ||--o{ intake_pins : "is pinned on"
  intakes ||--o{ intake_strokes : "is drawn on"
  intakes }o--o| specialties : "routed to"
  intakes ||--o| appointments : "ends in"
  doctors ||--o{ appointments : sees
  patients ||--o{ appointments : attends

  clinics {
    uuid id PK
    text slug UK
    text name
    text timezone
    text language
  }
  staff {
    uuid id PK
    text email UK
    text password_hash
    text role "admin, reception or doctor"
    uuid doctor_id FK
  }
  patients {
    uuid id PK
    text phone "unique per clinic"
    text name
    date date_of_birth
    int height_cm
    numeric weight_kg
  }
  intakes {
    uuid id PK
    text status "open, completed or emergency"
    jsonb facts
    jsonb report
    text summary
    jsonb slot_preference
    uuid specialty_id FK
  }
  intake_turns {
    bigint id PK
    text role "patient or agent"
    text text
  }
  intake_pins {
    uuid id PK
    text view "front or back"
    real x "0 to 1"
    real y "0 to 1"
    text part_id
  }
  appointments {
    uuid id PK
    uuid doctor_id FK
    timestamptz starts_at "unique per doctor"
    timestamptz ends_at
  }
```

Intakes and appointments also carry their clinic's id; those lines are left out of the picture.

- **Sessions** are cookies holding a random token; only its SHA-256 hash is stored
  (`patient_sessions`, `staff_sessions`). A patient's texted link (`patient_links`, also hashed)
  is good for 30 minutes; opening it signs nobody in until the person presses Continue on a page
  that names the clinic, which starts a patient session; that session lasts 90 days
  and is renewed by a use over a day after the last renewal, until the patient signs out. Staff passwords are stored as scrypt hashes.
- **`intakes.facts`** holds what the patient has said so far (complaint, location, onset, …) and
  the engine's two flags: which questions were already asked, and where the body picture stands.
  The "standing action" the screen acts on (`none`, `offer_slots`, `finish`, `emergency`) is
  derived from the intake's status and specialty, with no extra column.
- **`unique (doctor_id, starts_at)`** on `appointments` is what stops two patients booking the
  same slot.
- **`DB_SCHEMA`** names the Postgres schema; every connection sets its `search_path` to it, so
  the SQL never names a schema and several copies can share one database.

## One patient turn, end to end

The patient's answer arrives typed or spoken; from the server's point of view both are the same
request.

```mermaid
sequenceDiagram
  autonumber
  participant Pt as Patient
  participant W as Browser
  participant Gr as Gradium
  participant S as Server
  participant Ge as Gemini
  participant Db as Postgres

  alt spoken
    Pt->>W: speaks
    W->>Gr: microphone audio, 80 ms frames, through the gate
    Gr-->>W: words and pause predictions
    Note over W: turn rule decides the patient has finished
  else typed
    Pt->>W: types and sends
  end

  W->>S: POST /api/intake/:id/turn/stream
  S->>Db: save the patient's turn
  par reply
    S->>Ge: reply, new facts, which question it asks
    Ge-->>S: partial answer, then the whole
    S-->>W: text events, the provisional line so far
  and emergency check
    S->>Ge: is this an emergency, yes or no
  end
  Note over S: flow.ts settles the line: keep the model's<br/>only if it asks the question that is due
  S->>Db: save the agent's turn and the facts
  S-->>W: final event with say, facts and action
  W->>Pt: the bubble settles on the final text

  opt voice is on
    W->>Gr: the final text
    Gr-->>W: speech audio
    W->>Pt: plays it, the face and bars move with it
  end
```

- **The server decides what is asked, not the model.** `apps/server/src/intake/flow.ts` holds a
  fixed order of questions, each asked once. The model writes the wording and extracts the facts;
  its line is kept only when the question it says it is asking is the one that is due, otherwise
  a fixed line for that question is used. Once per intake the model may ask one follow-up of its
  own. `flow.ts` is pure and unit-tested.
- **The reply is streamed** as newline-delimited JSON (`routes/intake.ts`, read by
  `apps/web/src/patient/intake/stream.ts`). `text` events carry a provisional line that is shown
  but never saved or spoken; the single `final` event is the authority. Fixed lines (the body
  picture request, the offer of times) are sent at once without waiting for the model.
- **The turn is saved even if the browser stops reading**, and each intake runs one turn at a
  time (`intake/inflight.ts` in the process, a Postgres advisory lock in `intake/turnLock.ts`
  across instances). If the stream breaks, the screen reloads the intake and never
  sends the turn twice.
- **The body picture** is asked for by the second patient turn. The times are offered only when
  every question was asked and the picture is marked or declined. After the offer, the patient's
  words are only read as a wish for a time ("after 2 p.m."), which the server stores and uses to
  pick the slots it shows.
- **Booking closes the intake** and starts the report job on the server after the response: one
  Gemini call that writes the structured report and the summary in the clinic's language. The
  job is claimed in one SQL statement so it runs once, and it retries twice.

Models: the conversation uses the "instant" tier (default `gemini-3.5-flash-lite`, about one
second a turn), the report the "fast" tier (default `gemini-3.8-flash`, about ten seconds). Both
are set in `.env`; the helpers in `packages/partners/src/llm/` take any Vercel AI SDK model.

## Voice

The browser talks to Gradium directly, with a token the server mints for a signed-in session
(`POST /api/voice/token`); the API key never leaves the server. All of it is in `apps/web/src/voice/`.

- **When a turn ends** (`voice/turns.ts`). Gradium's realtime speech-to-text sends words a little
  behind the speaker, with predictions of whether a pause is coming. The rule: after speech, a
  likely pause triggers a probe that brings in the last held-back words; a finished phrase then
  ends the turn at once, while one that ends on a filler or an unfinished clause ("um", "and",
  "weil") waits for a longer, surer silence. The rule is a pure function, unit-tested on recorded
  sessions (`turns.fixture.json`).
- **Keeping talking, and interrupting** (`patient/Intake.tsx`). If the patient starts again while
  the reply is being fetched or within two seconds of it, the reply is taken back and the new
  words are joined to the last turn (`continues: true`). Speech over a reply that is already
  playing stops it and becomes the next turn.
- **Keeping the room out** (`voice/gate.ts`). A near-field gate sits between the microphone and
  Gradium. It tracks the level of the room and of the speaker and passes audio only while a
  block is clearly nearer the speaker's level; otherwise it sends silence at the same rate, so
  the turn rule keeps running. It is pure and unit-tested on synthetic level sequences. It cannot
  remove a second person as close and as loud as the patient, or a loud noise.
- **What the patient sees** (`patient/intake/`). A row of bars shows the gated microphone level
  (strong) and the assistant's own speech (faint), and a small face shows whether Tilda is
  waiting, listening, thinking or speaking. The drawing maths (`bars.ts`, `face.ts`) is pure and
  unit-tested.

## The emergency path

Every patient turn, also one after the times were offered, goes through two checks, started
alongside the reply (`apps/server/src/intake/conversation.ts`):

1. a bilingual phrase list (`intake/phrases.ts`), and
2. one yes/no model call over the conversation (`intake/model.ts`; retried once, and a failure
   counts as no).

If either fires, the model's reply is dropped, the intake's status becomes `emergency`, and the
answer is one fixed line with the action `emergency`. The screen replaces the conversation with a
fixed page that says to call 112 (`patient/intake/Emergency.tsx`); voice stops after that line is
said. An emergency intake offers no times and cannot be booked (`POST /api/booking/book` answers
409). When the phrase list already matches, nothing provisional is streamed first.

This is a safety net for obvious cases. It is not triage, and it can miss.

## Who sees what in the clinic

One rule, in one pure file: `apps/server/src/clinic/access.ts`, unit-tested. Every staff route
asks it after filtering by the staff member's clinic.

| Role      | Appointments     | Report, transcript, body picture | Members and Settings |
| --------- | ---------------- | -------------------------------- | -------------------- |
| Admin     | the whole clinic | yes                              | yes                  |
| Reception | the whole clinic | yes                              | no (403)             |
| Doctor    | only their own   | yes, for their own               | no (403)             |

Another doctor's appointment, or another clinic's, answers 404, the same as one that does not
exist. The patient's side is separate: `/api/intake` and `/api/pins` serve only the signed-in
patient's own intake, and staff can read an intake's marks but never write them. Nothing on the
patient portal links to `/clinic`.

Account rules (`clinic/memberRules.ts`, also pure and tested): an admin cannot remove or demote
themselves, the last admin cannot go, an email is used once, and a doctor account is tied to one
doctor who has no account yet. Removing an account deletes its sessions, so it is signed out at
once.

The demo's account switcher (`clinic/demo.ts`) answers 404 unless `DEMO_ACCOUNTS=true`, and its
SQL names the clinic `demo`, so it can never list or sign in another clinic's account.

## The body picture

The pictures are SVG layers saved as files under `f13-diagram/`; the app never draws a body at run
time. It reads them through `apps/web/src/atlas/manifest.ts`, the one place the version is named,
and cleans each SVG with DOMPurify before showing it (`atlas/Body.tsx`).

- **Version 2 is shown**: skeleton, surface muscles and body-surface regions, each from the front
  and from behind. F13 Espresso drew them tile by tile from renders of BodyParts3D, a 3D anatomy
  dataset (CC BY 4.0; the credit is shown under every body picture, `atlas/Credit.tsx`). Each
  outline was matched back to the dataset's structure and named with its English name, and each
  tile was checked against the dataset's positions. Most skeleton tiles passed; most muscle tiles
  are still unchecked (`f13-diagram/v2/README.md`). Version 1, F13's own textbook figures, stays in
  the repository.
- **A mark is a position.** A pin is a point from 0 to 1 on a shared frame; the patient only taps
  pins. A line (a list of such points, `intake_strokes`) comes from before the picture was
  tap-only: the clinic still sees an intake's lines, and the server still stores them. The part
  name stored with a pin is a best-effort label. Left and right are the patient's.
- **The picture opens where the patient said it hurts.** The server maps the words of the
  complaint to a region with a bilingual keyword table (`apps/server/src/pins/regions.ts`, no model
  call).
- **The clinic sees what lies under each mark**, read from the position on the shown layer and
  worded as a location, never as a finding.

It is a drawing of one adult male pose, not a clinical map.

## What is tested, and how

- **Unit tests** (`pnpm test`, Node's built-in runner; 216 tests in 37 files as of this writing).
  The logic that decides things is written as pure functions and tested without a browser, a
  database or keys: question order and take-backs (`intake/flow.ts`), early streamed lines
  (`early.test.ts`), patient basics (`basics.ts`), the turn rule and the gate (`voice/turns.ts`,
  `gate.ts`), slot maths and time preferences (`booking/`), access and member rules (`clinic/`),
  the SMS cap, the calendar's week maths, the stream reader, the drawing maths of the bars and the
  face, and the diagram's import rules.
- **Browser drives** (`.claude/skills/verify-tellmed/`, 21 of them). Each run gets its own
  Postgres schema, migrated and seeded, and its own ports; headless Chromium at 390×844 drives the
  real screens and each drive reads back the rows it caused. `journey` covers the whole path from
  the phone number to the clinic's report, in English and German. The drives call Gemini for
  real; they never open a voice session and never send an SMS.
- **Static checks**: `pnpm typecheck`, and `pnpm check` (Biome plus oxlint with strict vendored
  rules).
- **Not covered by automation**: a live voice conversation (checked by hand, and in headless
  Chrome with a fake microphone), SMS delivery (a text from the live demo reached a real phone once;
  delivery reports are not read), and behaviour on real phones.
