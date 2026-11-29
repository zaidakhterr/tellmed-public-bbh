# TellMed

**Patients point, F13 draws, doctors understand.**
[Watch the 2-minute demo video](https://www.loom.com/share/f42241121ca84ef99125966ea373218c).

When something hurts, patients struggle to describe it, but everyone can point to it. TellMed
lets a patient tell a clinic what is wrong by talking, and by tapping the place on a body picture
drawn by F13 Espresso, instead of filling in a long form before the appointment. An assistant called Tilda asks
the follow-up questions in English or German, the patient picks a free appointment, and the clinic
gets a short structured report with the patient's own words and the marked picture. Clinics get
complete intake notes before the patient arrives; patients who find forms hard get a conversation.

Built at Big Berlin Hack, November 2026. It is a hackathon prototype: it gives no diagnosis and no
medical advice, and it has not been assessed for clinical use or data-protection compliance.

## Live demo

- Demo video (2 minutes): <https://www.loom.com/share/f42241121ca84ef99125966ea373218c>
- Patient side: <https://tellmed.mlmaster.dev>
- Clinic side: <https://tellmed.mlmaster.dev/clinic>. Press the floating **Demo** button and pick
  an account (reception, admin or one of four doctors); no password is needed.
- Body atlas playground: <https://tellmed.mlmaster.dev/atlas/playground/>. The newest atlas F13
  Espresso drew; zoom in to see the structures named.

The demo clinic "Lindenpark Clinic", its doctors and staff, and the patients and reports it
starts with are fictional. Anyone can open the demo and add to it, and anyone can read what was
added, so please enter nothing real: use made-up symptoms and names. The sign-in link is texted to the number entered; only a development
server (with `SIGNIN_LINK_ON_SCREEN=true`, or without SMS keys) shows it
on the screen as well.

### Where to look, by partner

- **F13 Espresso:** [Built with F13 Espresso](#built-with-f13-espresso), below.
- **Aikido:** [docs/security.md](docs/security.md), the security write-up.
- **Google DeepMind (Gemini), Gradium, ClickHouse, Vonage:** [Partner APIs](#partner-apis), what
  each one does here and where its code is.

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

## Built with F13 Espresso

Every body picture in TellMed was drawn by F13 Espresso, an API that answers words, and
optionally one picture, with one SVG. The drawings are saved as files in `f13-diagram/`; the app
never draws a body while it runs. Where a patient points, what the picture zooms to and what the
clinic reads under each mark all come from the part names inside those drawings.

Why F13:

- **Its SVG is structured.** Each bone is a shape of its own that carries a name, so a tap means
  `right-patella`, not a pixel.
- **It draws from a reference picture.** Sent a render of the 3D dataset, it traces real anatomy
  instead of inventing a body.
- **The result is light.** About 2 GB of 3D meshes become six SVG layers of 568 KB in all, which
  any phone can load.

![The atlas playground zoomed on the knees: skeleton and muscles drawn by F13, the structures named, a pin on the right knee, unchecked tiles in dashed frames](docs/img/atlas-playground.webp)

### What F13 drew

1. **v1: textbook figures from words.** We sent 51 requests, all answered. A figure asked for
   by its usual textbook name ("the human skeleton, labelled") came back in 0.2 to 1.5 s with a
   `<title>`, a `<desc>`, real `<text>` labels and one `data-part` group per named part (up to
   28, for the circulatory system), and the whole-body figures share one body template. We kept
   13 whole-body layers: skeleton, muscles front and back, organs, nerves, vessels, five more
   systems and two photo versions. Good enough for a first demo, weak as anatomy.
2. **v2: the app's body picture, drawn from a 3D dataset.** F13 also draws from one reference
   picture sent with the words. We rendered the BodyParts3D anatomy dataset front and back, cut
   it into tiles small enough to draw in detail (touching structures in separate sets, so
   neighbours can't merge), had F13 draw each tile and checked every drawing against the dataset
   (below). This is the picture patients tap and the clinic reads:

   | Layer (parts, tiles checked) | Front         | Back          |
   | ---------------------------- | ------------- | ------------- |
   | Skeleton                     | 223, 36 of 38 | 200, 29 of 34 |
   | Surface muscles              | 157, 12 of 28 | 120, 3 of 24  |
   | Body-surface regions         | 30, 1 of 1    | 30, 1 of 1    |

3. **The playground atlas.** The same method over more passes: skeleton, muscles with depth
   peels, and organs, in a viewer that shows more names the further you zoom in
   ([live](https://tellmed.mlmaster.dev/atlas/playground/)). Drawn and checked:

   | System            |                 Front |       Back |
   | ----------------- | --------------------: | ---------: |
   | Skeleton          | 223 of 232 structures | 200 of 217 |
   | Muscles (visible) |            178 of 213 | 157 of 168 |
   | Organs            |            141 of 160 | 108 of 149 |

   ![The atlas playground zooming from the whole skeleton into the right hand, where every bone is named](docs/img/atlas-playground.gif)

### The requests

The F13 requests are logged in the repository. v1's 51 are in `f13-diagram/v1/log.md`. The atlas
(v2 and the playground) took 870 more, on 28 Nov from 20:12 to 01:26 Berlin time, logged one JSON
line each in [f13-diagram/pipeline/requests/](f13-diagram/pipeline/requests/): the time, the
words sent, the reference picture's name, the status, the seconds and the size of the answer.

| Pass                              | Requests | Drawings back | Mean time |
| --------------------------------- | -------: | ------------: | --------: |
| Exploring (outline, knee, hand)   |       50 |            48 |     8.0 s |
| First pass, skeleton and muscles  |      198 |           193 |     7.0 s |
| Skeleton, smaller tiles           |       66 |            65 |     6.1 s |
| Muscles, separated sets and depth |      303 |           277 |    15.5 s |
| Organs and vessels                |      253 |           233 |    19.4 s |
| **All**                           |  **870** |       **816** |    13.4 s |

826 of the 870 carried a reference picture. 54 attempts failed (52 with a 502, 2 with a 429),
over 22 figures: 12 of those came back on a later try, 10 never did. With v1 that is 921 requests.

### How a drawing is made and checked

```mermaid
flowchart TD
  A["Render of one tile of BodyParts3D"] --> B["One F13 request: the render and a few words"]
  B --> C["SVG drawing"]
  C --> D["Script fits it to the render and names each shape after the structure it overlaps most"]
  D --> E{"Outline within 3 units and centre within 2?"}
  E -- "yes" --> F["Named"]
  E -- "no" --> G["Left unnamed; the tile is redrawn or shown dashed"]
  F --> H["Tiles stitched into one atlas per system and view"]
  G --> H
  H --> I["The app's body picture, v2"]
  H --> J["The atlas playground"]
```

The rule in one line: a structure keeps its name only when the drawn shape overlaps it at IoU 0.5
or more, its outline lies within 3 frame units of the dataset's (95th percentile) and its centre
within 2. The body is 481.2 units tall, so 3 units is about 1 cm on the body.

### Where the drawings work in the product

| Patient: tap to pin                                                                                                      | Clinic: what lies under each mark                                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| <img src="docs/img/patient-body.webp" width="200" alt="The body picture sheet: a pin on the right knee of the skeleton"> | <img src="docs/img/clinic-appointment.webp" width="480" alt="One appointment in the clinic portal: the marked body picture and the report"> |

- **A tap stores a part.** A pin keeps its place on the frame and the id of the drawn part under
  it, such as `right-patella` on the skeleton layer.
- **The picture opens where it hurts.** When the patient has said "knee", the picture opens zoomed
  on the knee, from a keyword table (`apps/server/src/pins/regions.ts`), with no model call.
- **The clinic reads a location.** Under each mark the appointment page lists the named structures
  of the shown layer, worded as a location, never as a finding (`partsUnder` in
  `apps/web/src/atlas/Body.tsx`).

### What we learned using it

- **Two speeds.** In our 51 logged requests, a usual textbook name came back in 0.2 to 1.5 s with
  named parts. Ten requests worded otherwise (the skeleton from the back, the body from the front,
  the bones of the hand) took 8.9 to 38.4 s, and none of those answers had a named part. So v1
  used textbook names only, and from v2 on the names come from our check, not from F13.
- **Wording barely matters for textbook figures.** 17 of the 51 requests returned, byte for byte,
  a file another wording had already returned ("the circulatory system", "the major veins of the
  human body"), and a repeated request returns the same SVG.
- **Drawings from a picture differ on every run.** A re-run of the atlas gives other drawings and
  slightly different counts. That is why every drawing goes through the check, and a tile that
  fails is drawn again or shown dashed.
- **Rate limit.** At most 2 requests a second per email address. Our client
  (`packages/partners/src/espresso/`) starts requests 550 ms apart, retries a 429 after its
  `Retry-After`, and a 502 or 504, at most 3 attempts in all; a 422 means F13 found nothing to
  draw in the words.
- **What did not work.** A whole body asked for in words: slow, no names, not on the frame. The
  photo variants did not line up with the frame. One early probe with a whole-body reference
  picture (a screenshot of the atlas page) came back as 50 paths and no named part; it was not
  followed up, and the atlas used tiles instead. A key works for 48 hours; since the drawings
  are saved as files, only new drawings depend on it.
- **Limits.** Checked against a 3D atlas only; no clinician has reviewed the drawings. One adult
  male pose. Most of v2's muscle tiles are unchecked (front 12 of 28, back 3 of 24) and the
  playground's vessels mostly so (hidden unless `?systems=vessels`). Nerves, lung tissue and
  lymphatics are not in the source data. A mark names a location, not a finding.

Body pictures drawn from BodyParts3D, © The Database Center for Life Science, licensed under
[CC Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/)
(`f13-diagram/v2/NOTICE.md`, `f13-diagram/playground/NOTICE`).

### Where everything is

| Path                              | What                                                                     |
| --------------------------------- | ------------------------------------------------------------------------ |
| `packages/partners/src/espresso/` | Our F13 client: spacing, retries, reading the parts of an SVG            |
| `f13-diagram/v1/`                 | The textbook layers, one prompt file each, and the log of every request  |
| `f13-diagram/v2/`                 | The body picture the app shows, its import record and how it was checked |
| `f13-diagram/pipeline/`           | The scripts that rendered, requested, checked and stitched the atlas     |
| `f13-diagram/pipeline/requests/`  | The log of the atlas's 870 F13 requests, one JSON line each              |
| `f13-diagram/playground/`         | The atlas viewer and its data, with the dataset credit                   |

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

| Variable                              | Needed for                                                                                                                                                     |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                        | Everything. Any Postgres URL. We use ClickHouse managed Postgres; a local one works too (see below).                                                           |
| `GEMINI_API_KEY`                      | The conversation and the report ([Google AI Studio](https://aistudio.google.com/apikey)). Without it the seeded demo data and the clinic portal still work.    |
| `GRADIUM_API_KEY`                     | Voice. Without it the microphone button is disabled and the patient types.                                                                                     |
| `DEMO_ACCOUNTS=true`                  | The Demo button on the clinic pages: sign in as any account of the demo clinic with no password. Leave it off outside a demo.                                  |
| `VONAGE_API_KEY`, `VONAGE_API_SECRET` | Texting the sign-in link. Without them a development server shows the link on the screen; a production server never shows it, so patients can't sign in there. |
| `AIKIDO_BLOCK=true` or `AIKIDO_TOKEN` | Turns on the Aikido Zen runtime firewall.                                                                                                                      |
| `ESPRESSO_API_KEY`                    | Only for drawing new body diagrams (`pnpm diagram`). The app itself reads the saved SVG files.                                                                 |
| `DB_SCHEMA`                           | The Postgres schema the tables go in. Default `public`; set another name to keep a second copy apart in the same database.                                     |
| `PORT`, `WEB_PORT`                    | API port (default 8787) and web port (default 5173).                                                                                                           |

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

`/atlas/playground` on the app's own address is the viewer of the newest atlas (what F13 drew and
how it was checked: [Built with F13 Espresso](#built-with-f13-espresso)). Chips switch Skeleton,
Muscles, Organs and the names (Labels), and Depth shows a few muscle layers underneath. No screen
of the app links to it. The app's own body picture (`f13-diagram/v2`) still has the earlier
muscles; the newer muscles and the organs are only in the playground so far.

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
  `PUBLIC_ORIGIN`, which must be `https:` in production; without it no text is sent there), and it is a bearer token for 30
  minutes: whoever has the phone, or the text, gets a session. A session lasts until sign-out or
  90 days without a visit, so whoever holds a signed-in phone stays signed in. On a development server with
  `SIGNIN_LINK_ON_SCREEN=true`, or without keys,
  the link is shown on the screen (never in production), so whoever types a phone number gets that patient's session. A text from the live demo has reached a real phone, but delivery
  reports are not read, so a text the carrier drops goes unnoticed.
- **Outside production the database's certificate is checked only where its CA is set.** A remote
  database always gets TLS. In production the server is always verified, so a provider that signs
  each instance with its own CA needs `DATABASE_CA_CERT` (the live demo sets it). A development
  server without the variable connects encrypted only, with a warning. [docs/security.md](docs/security.md) has this and every other finding of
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
