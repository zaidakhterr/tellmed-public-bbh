# TellMed

TellMed lets a patient tell a clinic what is wrong by talking, and by marking the place on a body
picture, instead of filling in a long form before the appointment. An assistant called Tilda asks
the follow-up questions in English or German, the patient picks a free appointment, and the clinic
gets a short structured report with the patient's own words and the marked picture. Clinics get
complete intake notes before the patient arrives; patients who find forms hard get a conversation.

Built at Big Berlin Hack, November 2026. It is a hackathon prototype: it gives no diagnosis and no
medical advice, and it has not been assessed for clinical use or data-protection compliance.

## Live demo

- Patient side: <https://tellmed.mlmaster.dev>
- Clinic side: <https://tellmed.mlmaster.dev/clinic>. Press the floating **Demo** button and pick
  an account (reception, admin or one of four doctors); no password is needed.

The demo clinic "Lindenpark Clinic", its doctors and staff, and the patients and reports it
starts with are fictional. Anyone can open the demo and add to it, and anyone can read what was
added, so please enter nothing real: use made-up symptoms and names. The sign-in link is texted to the number entered; a server
without SMS keys, or with `SIGNIN_LINK_ON_SCREEN=true`, shows it on the screen instead.

## What works today

| One button to start                                                                                                                     | Show where it is                                                                                                              | Questions, then times                                                                                                                |
| --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| <img src="docs/img/patient-call.webp" width="240" alt="The patient's call screen: the clinic's name and one round Call TellMed button"> | <img src="docs/img/patient-body.webp" width="240" alt="The body picture sheet: a pin on the right knee of the skeleton view"> | <img src="docs/img/patient-intake.webp" width="240" alt="The intake conversation with Tilda, ending in a card of appointment times"> |

![The clinic's week calendar with appointments coloured by doctor](docs/img/clinic-calendar.webp)

![One appointment in the clinic portal: the marked body picture, a summary with severity, and the report](docs/img/clinic-appointment.webp)

Body pictures drawn from BodyParts3D, © The Database Center for Life Science, licensed under
[CC Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/).

- **Sign-in by phone number.** The patient enters a phone number and follows a link. With Vonage
  keys the link is texted and not shown; without them it is shown on the screen. Opening the link
  shows the clinic and the phone's last two digits and signs in on Continue. The link is good
  for 30 minutes and starts a session that lasts until the patient signs out, or 90 days without a
  visit. Signed in, the call screen shows what the clinic has on file (name, phone, date of birth
  and age, height, weight) and a Sign out button.
- **A spoken or typed intake.** Tilda asks one question at a time in a fixed order (what, where,
  since when, how it feels, how strong, what helps, other symptoms, medicines, allergies, then
  name, date of birth, height and weight), in English or German. Replies stream onto the screen.
  By voice, the patient can pause, keep talking or interrupt.
- **A body picture.** The patient taps to drop pins on the front or back of a body diagram,
  with a skeleton and a muscle view. It opens zoomed on the place the patient named, and the
  clinic sees which named structure lies under each mark, as a location and never as a finding.
- **Booking.** The patient picks from free slots of doctors with the right specialty and can ask
  for other times in words ("after 2 p.m.", "not on Monday").
- **Emergency words stop the intake.** Words that sound like an emergency replace the
  conversation with a page that says to call 112. No appointment is offered.
- **The clinic portal.** A week calendar, the list of appointments, and for each appointment a
  written summary, a structured report, the patient's own words, the transcript and the marked
  body picture. Reports are written in the clinic's language (English for the demo clinic; an admin can switch
  it to German in Settings).
- **Roles.** Reception and admin see the whole clinic; a doctor's account sees only its own
  appointments. An admin manages accounts and the clinic's settings.

## Setup from a fresh clone

You need **Node 24** and a **Postgres database**. Everything below runs from the repository root.

### 1. Install

```sh
git clone https://github.com/zaidakhterr/tellmed-public-bbh.git
cd tellmed-public-bbh
corepack enable   # once; makes `pnpm` the version pinned in package.json (pnpm 11.21)
pnpm install
```

If `corepack enable` needs rights you don't have, skip it and write `corepack pnpm` wherever this
page says `pnpm`. A global pnpm 10.29 or later also works as it is: it reads `packageManager` and
runs the pinned version.

### 2. Configure

```sh
cp .env.example .env
```

Then fill in `.env`. Every variable is optional and explained in `.env.example`; a partner without
its key reports "not configured" and only its own feature is off.

| Variable                              | Needed for                                                                                                                                                  |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                        | Everything. Any Postgres URL. We use ClickHouse managed Postgres; a local one works too (see below).                                                        |
| `GEMINI_API_KEY`                      | The conversation and the report ([Google AI Studio](https://aistudio.google.com/apikey)). Without it the seeded demo data and the clinic portal still work. |
| `GRADIUM_API_KEY`                     | Voice. Without it the microphone button is disabled and the patient types.                                                                                  |
| `DEMO_ACCOUNTS=true`                  | The Demo button on the clinic pages: sign in as any account of the demo clinic with no password. Leave it off outside a demo.                               |
| `VONAGE_API_KEY`, `VONAGE_API_SECRET` | Texting the sign-in link. Without them the link is shown on the screen (with them too when `SIGNIN_LINK_ON_SCREEN=true`).                                   |
| `AIKIDO_BLOCK=true` or `AIKIDO_TOKEN` | Turns on the Aikido Zen runtime firewall.                                                                                                                   |
| `ESPRESSO_API_KEY`                    | Only for drawing new body diagrams (`pnpm diagram`). The app itself reads the saved SVG files.                                                              |
| `DB_SCHEMA`                           | The Postgres schema the tables go in. Default `public`; set another name to keep a second copy apart in the same database.                                  |
| `PORT`, `WEB_PORT`                    | API port (default 8787) and web port (default 5173).                                                                                                        |

No Postgres at hand? This starts a throwaway one in Docker. It has no password, so it listens on
this machine only:

```sh
docker run -d --name tellmed-db -e POSTGRES_HOST_AUTH_METHOD=trust -p 127.0.0.1:5432:5432 postgres:17
```

and in `.env`:

```sh
DATABASE_URL=postgresql://postgres@127.0.0.1:5432/postgres
```

### 3. Create the tables and the demo clinic

```sh
pnpm db:migrate   # prints the schema and the migrations it applied
pnpm db:seed      # the fictional clinic "demo": doctors, patients, appointments, reports
```

Both are safe to run again. `pnpm db:seed -- --links` also prints a sign-in link path for each
seeded patient, good for 24 hours (a plain run keeps these tokens out of the log).

### 4. Run

```sh
pnpm dev
```

- Patient side: <http://localhost:5173>. Tap **Call TellMed**, enter any phone number and follow
  the link shown on the screen.
- Clinic side: <http://localhost:5173/clinic>. Sign in with one of the demo logins.

Demo logins (fictional, created by the seed), all with the password `tellmed-demo`:

| Email                                                         | Role      |
| ------------------------------------------------------------- | --------- |
| `staff@demo.tellmed.example`                                  | reception |
| `admin@demo.tellmed.example`                                  | admin     |
| `brandt@`, `keller@`, `demir@`, `winter@demo.tellmed.example` | doctor    |

Voice needs a browser with a microphone. `localhost` counts as a secure origin, so it works in
development without HTTPS.

## Commands

| Command                           | What it does                                                                  |
| --------------------------------- | ----------------------------------------------------------------------------- |
| `pnpm dev`                        | API server and Vite dev server, reading the root `.env`                       |
| `pnpm build && pnpm start`        | The whole app on `PORT` from one Node process, no Vite                        |
| `pnpm test`                       | Unit tests (Node's built-in runner)                                           |
| `pnpm check`                      | Biome and oxlint; `pnpm fix` applies the safe fixes                           |
| `pnpm typecheck`                  | TypeScript over every package                                                 |
| `pnpm db:migrate`, `pnpm db:seed` | Tables and demo data, into `DB_SCHEMA`                                        |
| `pnpm db:list [slug]`             | One clinic's appointments (`demo` by default) with doctor, patient and time   |
| `pnpm smoke`                      | One cheap live call per configured partner (it opens a Gradium voice session) |

## How to verify

```sh
pnpm check && pnpm typecheck && pnpm test && pnpm build
```

`pnpm test` runs the unit tests of the pure logic: the question order, when a spoken turn ends,
the microphone gate, slot maths, time preferences, who sees what, the member rules, the stream
reader and the drawing maths. They need no keys and no database.

The browser checks live in `.claude/skills/verify-tellmed/`. They start a throwaway copy of the app
in its own Postgres schema, drive it with headless Chromium at phone size, and keep screenshots and
the rows they read back. They need Linux, `DATABASE_URL` and, for the conversation,
`GEMINI_API_KEY`. Stop `pnpm dev` first: Vite allows one dev server per checkout, and the launcher
starts its own.

```sh
node .claude/skills/verify-tellmed/verify.ts launch --minutes 30   # in one terminal; stays up
node .claude/skills/verify-tellmed/verify.ts wait                  # in another: waits for READY
node .claude/skills/verify-tellmed/verify.ts drive journey         # phone number to clinic report
node .claude/skills/verify-tellmed/verify.ts all                   # every drive
node .claude/skills/verify-tellmed/verify.ts cleanup               # stops it and drops its schema
```

`journey` walks the whole patient path (phone number, conversation, body pin, booking) and then
reads the report in the clinic portal. The folder's `SKILL.md` and `features/README.md` list every
drive and what it proves.

## Deployment

One container: the Node server answers `/api` and serves the built web app on the same port. The
live demo runs that image behind a Cloudflare Tunnel. [docs/deploy.md](docs/deploy.md) has the
commands, and an untested Cloud Run variant.

## APIs, frameworks and tools

### Partner APIs

What Aikido's code review and scans found, what we fixed and the test behind each fix:
[docs/security.md](docs/security.md).

| Partner                                | What it does here                                                                                                                                                       | Where                                                                                                     |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Google DeepMind Gemini                 | Tilda's replies, the facts taken from each answer, the emergency check, time preferences, the report and summary                                                        | `packages/partners/src/gemini/`, `apps/server/src/intake/model.ts`                                        |
| Vercel AI SDK (`ai`, `@ai-sdk/google`) | The model-agnostic layer every Gemini call goes through: text, objects, streamed partial objects                                                                        | `packages/partners/src/llm/`                                                                              |
| Gradium                                | Realtime speech-to-text and text-to-speech; the browser talks to it with a short-lived token from the server                                                            | `packages/partners/src/gradium/`, `apps/server/src/routes/voice.ts`, `apps/web/src/voice/`                |
| ClickHouse (managed Postgres)          | All of the app's data                                                                                                                                                   | `packages/partners/src/postgres/`, `apps/server/src/db/`                                                  |
| Vonage                                 | Texts the sign-in link, capped per number and per hour. A text from the live demo reached a real phone; delivery reports are not read                                   | `packages/partners/src/vonage/`, `apps/server/src/routes/patient.ts`, `apps/server/src/patient/smsCap.ts` |
| Aikido Zen                             | Runtime firewall inside the Node process, loaded before the server starts                                                                                               | start scripts in `apps/server/package.json`, `Dockerfile`                                                 |
| F13 Espresso                           | Drew the body diagram: SVG layers from text prompts (v1) and, for the version shown, from renders of a 3D anatomy dataset, tile by tile. The results are saved as files | `packages/partners/src/espresso/`, `scripts/diagram.ts`, `scripts/diagram-import.ts`, `f13-diagram/`      |

### Frameworks, libraries and assets

| Name                                | What it does here                                                                                                                                         | Where                                                                      |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Node 24                             | Runs the server's TypeScript directly (type stripping, no build step)                                                                                     | `apps/server/`                                                             |
| Hono                                | The HTTP API; its route types reach the web client through `hono/client`                                                                                  | `apps/server/src/app.ts`, `apps/server/src/routes/`, `apps/web/src/api.ts` |
| zod                                 | Validates request bodies, environment variables and model answers                                                                                         | `apps/server/src/routes/`, `packages/partners/src/env.ts`                  |
| postgres (postgres.js)              | The Postgres client; plain SQL, no ORM                                                                                                                    | `packages/partners/src/postgres/`                                          |
| React 19                            | The web app                                                                                                                                               | `apps/web/src/`                                                            |
| Vite                                | Dev server and production build                                                                                                                           | `apps/web/vite.config.ts`                                                  |
| react-router                        | Client routes, declarative mode                                                                                                                           | `apps/web/src/App.tsx`                                                     |
| Tailwind CSS 4                      | Styling from design tokens                                                                                                                                | `apps/web/src/index.css`                                                   |
| shadcn/ui on Base UI                | Buttons, dialogs, sheets, tabs (vendored components)                                                                                                      | `apps/web/src/components/ui/`                                              |
| Hugeicons (free stroke-rounded set) | Icons and the logo mark                                                                                                                                   | `apps/web/src/components/Icon.tsx`, `Logo.tsx`                             |
| sonner                              | Toasts                                                                                                                                                    | `apps/web/src/Frame.tsx`                                                   |
| DOMPurify                           | Cleans each diagram SVG before it is put in the page                                                                                                      | `apps/web/src/atlas/Body.tsx`, `apps/web/src/Figure.tsx`                   |
| Geist (variable font)               | The typeface, bundled from `@fontsource-variable/geist`                                                                                                   | `apps/web/src/index.css`                                                   |
| BodyParts3D                         | The 3D anatomy dataset the body pictures are drawn from (CC BY 4.0, © The Database Center for Life Science); the credit is shown under every body picture | `f13-diagram/v2/`, `apps/web/src/atlas/Credit.tsx`                         |
| `@gradium/sdk`                      | Gradium's client in the browser and on the server                                                                                                         | `apps/web/src/voice/`, `packages/partners/src/gradium/`                    |

### Tools

| Name                  | What it does here                                                                                                           | Where                                  |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| TypeScript            | Types across server, web and partner clients                                                                                | `tsconfig.base.json`                   |
| pnpm workspaces       | One repository, three packages                                                                                              | `pnpm-workspace.yaml`                  |
| Biome                 | Formatter and linter                                                                                                        | `biome.json`                           |
| oxlint                | Second linter, with the vendored anti-slop rules                                                                            | `.oxlintrc.json`, `tools/oxlint/`      |
| Node test runner      | Unit tests, no test framework                                                                                               | `**/*.test.ts`                         |
| Playwright (Chromium) | Drives the real app in the browser checks                                                                                   | `.claude/skills/verify-tellmed/`       |
| Docker                | The production image                                                                                                        | `Dockerfile`                           |
| Cloudflare Tunnel     | Puts the container on the public address of the live demo                                                                   | [docs/deploy.md](docs/deploy.md)       |
| Agentation            | Optional feedback toolbar for a dev server under review; a dev dependency that loads only when its endpoint variable is set | `apps/web/src/Feedback.tsx`            |
| Claude Code           | The code was written by Claude Code agents, directed and reviewed by the team                                               | `AGENTS.md` is their working reference |

## Atlas playground

`/atlas/playground` on the app's own address is a stand-alone viewer of the newest body atlas:
a layered body (surface, skeleton, muscles, organs) that shows more anatomy the further you zoom
in, with every structure named from the dataset.
Chips switch Skeleton, Muscles, Organs and the names (Labels), and Depth shows a few muscle
layers underneath. No screen of the app links to it.

It is drawn by F13 Espresso from renders of BodyParts3D (CC BY 4.0, credited on the page and in
`f13-diagram/playground/NOTICE`). Every drawing was checked by a script against the 3D dataset: a
structure keeps its name only when its drawn outline lies within 3 frame units of the dataset's
and its centre within 2. Drawn and checked:

| System            |                 Front |       Back |
| ----------------- | --------------------: | ---------: |
| Skeleton          | 223 of 232 structures | 200 of 217 |
| Muscles (visible) |            178 of 213 | 157 of 168 |
| Organs            |            141 of 160 | 108 of 149 |

Limits: it is checked against a 3D atlas, not reviewed by a clinician. Drawings that did not pass
are shown dashed and marked unchecked. Vessels are mostly unchecked and hidden (`?systems=vessels`
shows them). Nerves, lung tissue and lymphatics are not in the source data. A mark on the body
names a location, not a finding. The app's own body picture (`f13-diagram/v2`) still has the
earlier muscles; the newer muscles and the organs are only in the playground so far.

The viewer and its data are in `f13-diagram/playground/` (`pnpm build` builds it into the web
app's `dist/atlas/playground/`; `pnpm --filter @tellmed/atlas-playground dev` runs it alone). The
scripts that drew and checked it, with what a re-run needs, are in `f13-diagram/pipeline/`.

## Known limits

- **A prototype with fictional data.** No diagnosis, no triage beyond the emergency page, no
  medical advice. The report is written by a language model from the conversation and can be
  wrong or incomplete; it is meant to be read next to the transcript.
- **The emergency check can miss.** It is a bilingual phrase list plus one yes/no model call: a
  safety net for obvious cases, not a triage system.
- **The phone number is the only factor.** With Vonage keys the sign-in link is only texted (to
  `PUBLIC_ORIGIN`; in production without it no text is sent), and it is a bearer token for 30
  minutes: whoever has the phone, or the text, gets a session. A session lasts until sign-out or
  90 days without a visit, so whoever holds a signed-in phone stays signed in. Without keys, or with
  `SIGNIN_LINK_ON_SCREEN=true`, the link is shown on the screen, so whoever types a phone number
  gets that patient's session. A text from the live demo has reached a real phone, but delivery
  reports are not read, so a text the carrier drops goes unnoticed.
- **The database's certificate is checked only where its CA is set.** A remote database always
  gets TLS, and the live demo also verifies the server (`DATABASE_CA_CERT`). The provider signs
  each instance with its own CA, so a fresh clone without the variable connects encrypted only,
  with a warning. [docs/security.md](docs/security.md) has this and every other finding of
  Aikido's review and scans.
- **Voice is the least proven part.** Its automated checks run in headless Chrome with a fake
  microphone, and the rule for when a turn ends is tested on recorded sessions. Whether a phone's
  echo cancellation keeps the assistant from hearing itself is not tested. The microphone gate
  cannot remove a second person who is as close and as loud as the patient.
- **One spoken conversation at a time.** The Gradium key allows two sessions at once, and one
  patient speaking and listening uses both.
- **The body picture is a drawing of a 3D dataset, not a clinical map.** It was drawn by F13
  Espresso from BodyParts3D renders and checked tile by tile against the dataset: most of the
  skeleton passed, most of the muscles are still unchecked. One adult male pose; no organs,
  vessels or nerves; part names in English only.
- **One clinic.** Clinics are created by the seed; `/clinic/register` is a "coming soon" page.
- **One server process is what has run.** Each intake's turns take a Postgres advisory lock, so
  two instances keep them in order (checked with two processes), but the rate limits are kept in
  each process's memory. One process lets five turns hold the lock at once, so about 80 turns at
  the same moment would get `busy`.
- **The Demo button signs anyone in as any demo account.** It exists only for the demo clinic and
  is off unless `DEMO_ACCOUNTS=true`.
- **On an iPhone the installed app keeps its own cookies,** so a sign-in link from the text, opened
  in Safari, does not sign it in (on Android it shares Chrome's session).
- **No CI.** The checks above are run locally before each merge.

## Documentation

- [docs/architecture.md](docs/architecture.md): how it fits together, the data model, one patient
  turn end to end, voice, the emergency path, who sees what, what is tested.
- [docs/deploy.md](docs/deploy.md): the container and the tunnel; Cloud Run as an untested option.
- [docs/security.md](docs/security.md): the security write-up: every finding of Aikido's code
  review and scans with what we did and the test that proves it, our own stress test, and what is
  not fixed.
- [AGENTS.md](AGENTS.md): the full internal reference (every route, rule and trap).
- [f13-diagram/v2/README.md](f13-diagram/v2/README.md): the body diagram the app shows, how it
  was drawn and checked, and its licence notice (`NOTICE.md`). `f13-diagram/v1/` is the first
  version.
- [.claude/skills/verify-tellmed/SKILL.md](.claude/skills/verify-tellmed/SKILL.md): the browser
  checks.
