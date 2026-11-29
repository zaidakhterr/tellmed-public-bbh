# TellMed

A platform for clinics that lets patients describe their symptoms by voice and by pointing at a
body picture, instead of filling in a long form. Built at Big Berlin Hack (submission Sunday
29 Nov 2026, 14:00).

- **Patient portal** (`/`, the demo clinic, and `/c/<clinic-slug>`): one big "Call TellMed" button;
  phone number and texted link the first time, then a spoken intake with follow-up questions, pins
  on a body picture, an appointment picked from a card. Nothing on it links to the clinic portal.
- **Clinic portal** (`/clinic`, reached only by its address): staff sign in (reception, admin or a doctor) and land on a week
  calendar of appointments; each opens with its report and the pinned body picture.

The whole journey works as a prototype: phone sign-in (the link is texted, and shown on screen only outside production: with
`SIGNIN_LINK_ON_SCREEN=true`, or while Vonage has no keys), a typed or spoken conversation, body pins, booking, and the clinic's view with the report.
The `journey` drive of the `verify-tellmed` skill proves it in one command.

## Layout

- `packages/partners/src/<partner>/`: one client per partner, created on first use. `env.ts` holds
  each partner's env schema; `env.gemini()` throws `PartnerNotConfigured` without keys, which the
  server turns into a 503.
- `packages/partners/src/llm/`: model-agnostic helpers on the Vercel AI SDK (`object`,
  `objectStream` (partial objects as they arrive, then the whole), `classify`, `decide`). They
  default to Gemini. No call waits longer than `modelTimeoutMs` (60 s; `timeoutMs` per call): a
  timed-out call rejects with `TimeoutError`, a streamed one ends its partials and rejects its
  output.
- `apps/server`: Hono on Node. `src/index.ts` is the entry, `src/app.ts` mounts each area's chain
  with `.route()` in one chained expression, so `AppType` carries every route to the web client.
  `GET /api/health` reports which partners have keys. Every answer, the web app's files included,
  carries the headers of `src/securityHeaders.ts` (pure, tested): no sniffing, no framing by another
  site, the referrer cut to the origin, and in production HTTPS only for this host. Every `/api/*`
  answer also carries `Cache-Control: no-store` unless its route sets its own (the streamed turn
  keeps `no-cache, no-transform`). A body over 1 MB (`maxBodyBytes`) is refused with 413 before it
  is read. An error no route handled answers in `src/errorAnswer.ts`'s words (pure, tested): Hono's
  own 4xx as it is, a value Postgres can't take (SQLSTATE class 22: a NUL byte, a date out of
  range) as `400 invalid input`, anything else as `500 internal error`; the log gets one line
  (`errorLogLine` in `errorAnswer.ts`: method, route, class, a plain code), never the message or
  the object. A partner without keys answers 503 `{ error: "service not available right now",
  code: "unavailable" }`; which partner and which variables go to the log only. `/api/*` passes a cross-site guard first (`src/guard/crossSite.ts`, pure, table-tested,
  mounted by `guard/crossSiteGuard.ts`): 403 `cross_site` for a request with `tm_patient` or
  `tm_staff` and `Sec-Fetch-Site: cross-site`, for any cross-site write, and for a write whose
  `Origin` is neither `PUBLIC_ORIGIN` nor the host it reached (host and port only); no `Origin`
  and no `Sec-Fetch-Site` (curl) passes, and `GET /api/patient/link/*` is never refused. Then the
  rate limits (`guard/rateLimit.ts`, pure, tested: an in-memory sliding window per key, at most
  20,000 keys; past the cap it evicts the stalest key under half its limit first, then the
  stalest not blocked, so a flood of new keys can't reset a blocked one; `guard/limits.ts` applies
  them, the address limits before the body limit in `app.ts`, so a refused oversized request
  still counts), each one line of `rateLimits`, per 10 minutes:
  `/start` 120 and staff login 120 per address, failed logins 8 per address and email, demo login
  300 per address, `/api/voice/token` 120 per signed-in account, every other write 3000 per
  address. Failed staff logins (`loginFailures`) are counted before the password check (`begin`)
  and given back when it was right (`succeeded`), so many attempts at once stop at the limit and a
  right password costs nothing. The login's email is at most 254 characters, its password at most
  1024; an unknown email still runs one scrypt check against a dummy hash (`checkStaffPassword` in
  `session.ts`), so both take the same time. A refusal is 429 with `Retry-After` and `{ code: "rate_limited" }`; `RATE_LIMITS=off`
  switches them off. They are per process. The address is the socket's, or the header that
  `CLIENT_ADDRESS_HEADER` names (`CF-Connecting-IP` behind Cloudflare; `addressHeader`, tested):
  unset, no header is believed, so a client can't buy a fresh allowance with a made-up one. They include an
  enforced Content-Security-Policy (`src/csp.ts`, pure, tested): everything from this origin; the
  inline scripts of the built `index.html` by SHA-256, read from the build when the server starts
  (`src/webBuild.ts`), so a rebuild needs a restart; `blob:` in `script-src` for the capture
  worklet; `wss://api.gradium.ai` for speech; styles from this origin only (`style-src 'self'`: no
  `<style>` element and no `style` attribute in markup; React's `style` props go through the CSSOM
  and are fine); no frames, objects, eval or other hosts. It fits the build only (Vite's HTML never gets it). A new inline
  script in `index.html` is hashed by itself; a new host, worker, font, `data:` image, iframe or
  anything that injects a `<style>` (or markup with `style="…"`) needs a line in `csp.ts`, or
  better, a way around it.
- `apps/web`: Vite, React, Tailwind, `react-router` in declarative mode. `src/App.tsx` holds the
  routes (the lazy screens come from `src/screens.tsx`, see Loading below), `src/Frame.tsx` the
  page frame with the language switcher, `src/api.ts` the typed client.
  `src/atlas/` is the body atlas screen (`/dev/atlas`, also `/?atlas`); its `manifest.ts` re-exports
  the diagram from `f13-diagram/` (see below). `src/Figure.tsx` sanitises an F13 SVG and zooms to
  its `data-part` ids.
- `apps/web/src/i18n/`: English and German, no library. An area declares its strings with
  `defineStrings({ en: {...}, de: {...} })` (a key missing in one language fails typecheck) and
  reads them with `useStrings(strings)`. The language defaults from the browser and is remembered
  in localStorage.
- `scripts/smoke.ts`: one cheap live call per configured partner. `scripts/diagram.ts`
  (`pnpm diagram`) draws the body diagram with F13 from its prompt files (only its owner runs it).
  The diagram scripts keep every path in its folder (`scripts/diagram/paths.ts`, tested): a version
  is `v<number>`, reads and writes are resolved with `realpath`, and a reference's size is checked
  before it is read.
- F13's Espresso API guide is not in the repository (it is F13's to share); what the app uses of
  the API is the client in `packages/partners/src/espresso/`.
- `README.md`: the page for a reader new to the project (the live demo, setup from a fresh clone,
  the table of every API, framework and tool, known limits). `docs/architecture.md`: one page on
  how it fits together, with the diagrams. `docs/img/` holds the README's screenshots
  and the playground's GIF (frames from headless Chromium, put together with ffmpeg). When a
  change makes a line in them untrue (a setup step, a route in a diagram, a limit), correct it in
  the same change.
- `tools/oxlint/anti-slop/`: vendored lint rules. Do not edit; see its `UPSTREAM.md`.
- `apps/web/src/components/ui/`: shadcn/ui on Base UI (`@base-ui/react`, not Radix). Import with
  `@/components/ui/<name>.tsx`; for a link styled as a button pass
  `nativeButton={false} render={<Link … />}`. `Frame` mounts the sonner `Toaster`, so `toast()` from
  `sonner` works on every screen: sonner's stylesheet comes from `sonner/dist/styles.css`, imported
  in `main.tsx` after `index.css`; the build (`sonnerStylesheet` in `vite.config.ts`, rule in
  `apps/web/build/sonnerStyles.ts`, tested) takes sonner's run-time `<style>` out and fails if
  sonner stops injecting it the expected way (the dev server still has sonner's own `<style>`, with
  no policy there). Toasts follow the app's theme (the `dark` class, never the
  system), take the page's font and a size in rem, and stay below a notch; a failure that can
  repeat passes an `id`, so it shows one toast. Vendored, so Biome and oxlint skip it. Add one with
  `pnpm dlx shadcn@latest add <name>` from `apps/web` (`components.json` names Hugeicons as the
  icon library; swap any icon a new component brings to the `Icon` wrapper by hand). Selects are
  native: `NativeSelect` and `NativeSelectOption` from `native-select.tsx`, a `<select>` shaped
  like the inputs (a pill, same height, border and focus ring; `className` sizes its wrapper).
  There is no Base UI select; every select has a visible label or an `aria-label`.
  Every "pick one of two or three" is one segmented control, its look in
  `@/components/Segmented.tsx`: a pill track in `bg-muted`, the chosen segment a `bg-background`
  pill with `shadow-sm` and the foreground label, the others muted; 36 px tall (`max-md:h-11` on
  clinic screens), no sliding, only the press scale. `Segmented` and `Segment` (`aria-pressed`
  buttons; `stretch` for equal halves) serve views and languages (EN / DE in the patient header
  and the clinic sidebar, Front / Back and Skeleton / Muscles on the body picture, the atlas's
  mode); `tabs.tsx` takes the same classes, so a tab list (Report / Transcript) looks the same.
  Filters that toggle off (doctor chips, the slot card's chips) and the calendar's day strip
  are not segmented controls.
- Feedback toolbar (`src/Feedback.tsx`, mounted in `main.tsx`): Agentation's toolbar for leaving
  notes on the running page (click an element, write what should change). It loads only when
  `VITE_AGENTATION_ENDPOINT` names an annotation store, and that is set in the environment of the
  one dev server under review (`VITE_AGENTATION_ENDPOINT=<store url> pnpm dev`), never in `.env`:
  the verify drives and every other instance must stay without it. Agents read the notes with the
  `agentation` MCP tools and act only on sessions whose URL is that dev server. The package is a
  dev dependency under the PolyForm Shield licence (not MIT).
- Theme: tokens in `index.css`, a calm medical palette: teal primary, mint tints, warm white
  background, slate text, checked for WCAG AA. **Light is the default**; the `dark` class on
  `<html>` switches to the matching dark tokens (no toggle yet). Screens use tokens
  (`bg-primary`, `text-muted-foreground`, …), never colour literals. Red is only for the emergency
  page (its own tokens, `--emergency`, `-foreground` and `-ink`, the same in both themes), errors
  and the marks on the body picture; the body picture stays on white in both themes.
  Shape: rounded and soft, with one cap. The large control (`size="lg"`, `icon-lg`) is 48 px
  (`--control-lg`) and wraps a long label; half of it, `--radius-max` (24 px), is the roundest
  corner in the app, and every `rounded-*` step in `index.css` is capped at it
  (`apps/web/src/radius.test.ts` checks the tokens and rejects `rounded-[…]` values in screens).
  Controls up to 48 px are pills (`rounded-full`, set in `components/ui/`: buttons, inputs,
  selects, tabs, chips, badges, the language switcher); the large button takes `rounded-2xl`, a
  pill at 48 px that stays at 24 px when its label wraps. Surfaces take a step by size:
  `rounded-sm` 8 px for a box inside a card (a rounded box inside a rounded box takes the outer
  radius minus the padding), `md` 12 px for a calendar block or menu item, `lg` 16 px for a compact
  surface (an appointment card in the list, a chat bubble, a slot, the sidebar's clinic block and
  account card), `xl` 20 px for cards, dialogs and the body picture, `2xl` 24 px for sheets and big
  panels (the calendar). Only true circles go past 24 px (the call button, "Start talking").
- Motion: tokens in `index.css` (`--ease-out`, `--ease-in-out`, `--ease-drawer` as Tailwind
  `ease-*`, and `--duration-press`, `-enter`, `-word`, `-sheet`, `-sheet-out`); no other curves,
  no `transition: all`, transform and opacity only. Tailwind moves things with the `translate`
  and `scale` properties, not `transform`: a transition list has to name those (or use
  `transition-transform`), or the change snaps. Buttons press to `scale(0.97)`; a reply bubble or
  card eases in (`.enter`, 240 ms), a heard word settles (`.word-in`), the bottom sheet slides with
  the drawer curve (420 ms) and leaves faster (300 ms). A loading mark takes `.late`: it shows
  only after 300 ms, so a quick load shows nothing. Under `prefers-reduced-motion` things fade but
  nothing moves. The base layer also removes the tap flash and pull-to-refresh, makes touch fields
  16 px at least (no iOS zoom; they still grow with the reader's text size) and keeps control
  labels from being selected on a long press. `hover:` styles apply only to a device that hovers
  and points finely (the variant is redefined in `index.css`), so a tap leaves no hover behind.
- A bottom sheet with `onDragClose` (`components/ui/sheet.tsx`) has a grab handle
  (`[data-slot="sheet-handle"]`): while the finger is down the sheet follows it 1:1 (written to
  the element, no state), an upward pull gives way a little, and letting go either snaps back or,
  after 30% of the sheet's height or a flick, closes it from where the finger left it. The maths
  is `components/sheetDrag.ts` (pure, unit-tested). The body picture's sheet uses it; closing this
  way is the same as ×.
- `Frame` is a column at least as tall as the screen. A screen that fills it and scrolls inside
  marks its root `data-fill` (the conversation does): the frame is then exactly as tall as the
  screen and the screen takes `h-full`, so it gets what the header leaves, however tall the header
  is (a notch, large text). Don't subtract a fixed header height.
- Icons: Hugeicons' free stroke-rounded set only (`@hugeicons/core-free-icons`; the other styles
  are paid). Draw every icon with `<Icon icon={XIcon} />` from `@/components/Icon.tsx` (16 px,
  one stroke width, decorative unless given `label`). No `lucide-react`.
- Logo: `@/components/Logo.tsx` has `LogoMark` and `Logo` (mark and word), the free call-add icon
  made two-tone on the tokens (`--brand-tint`, `--brand-plus`). `apps/web/public/` holds the
  favicon (an SVG tile with fixed colours), its PNGs, the Apple icon and the web manifest; when
  `favicon.svg` changes, redraw the PNGs from it (headless Chrome at 32, 180 opaque, 192, 512 px,
  and `icon-maskable-*` at 192 and 512: a square teal tile, the glyph at 72% inside the safe zone).
  The manifest and the `apple-mobile-web-app-*` metas in `index.html` make the site installable
  (standalone, one manifest for the whole origin, the clinic included); there is deliberately no
  service worker, so nothing can serve a stale build (Chrome installs without one since 108 on
  Android).

### Loading

The call screen is usable in about 2 s on a slow phone (4x CPU, Slow 4G; it was 4 s). Keep these:
`App.tsx` imports only the frame and the call screen, and every other screen is lazy in
`src/screens.tsx` (a new screen goes there; a static import of one from `App.tsx`, `Home.tsx`,
`Frame.tsx` or `Entry.tsx` puts it back into the first script). `fewChunks` in `vite.config.ts`
sorts the modules into three scripts, `index` (all the first script imports; `voice/` is in it
because the call button needs `primeAudio()` inside the tap), `shared` (what several lazy screens
use) and one per screen; left to the bundler a page waits on a dozen small files. One `Suspense`
boundary (`Screens`) sits above every route, so the current screen stays until the next chunk is
there; the call screen preloads the intake's chunks, and `openedAt` preloads a lazy screen's
chunks when the page is opened at its address. A script in `index.html` starts the first
screen's GETs before the app's script arrives, and `src/early.ts` hands each answer to the API
client under three rules (once, not after 10 s, none after a request that is not a GET). The
build writes `.br` and `.gz` copies that the server sends; `assets/` is `immutable` for a year,
everything else `no-cache`, and a missing file under `assets/` is a 404, never the page. The
`load-fast` drive covers what a dev server has; chunks and headers exist only in a build.

### Body diagram

`f13-diagram/<version>/` holds the body pictures: prompts, SVGs, `manifest.ts`, `SPEC.md` (what
the app needs), `README.md` (how to iterate) and `log.md`. The app shows **v2**: skeleton, surface
muscles and body-surface regions, front and back (`skeleton`, `muscles`, `body-front`,
`skeleton-back`, `muscles-back`, `body-back`), drawn by F13 from BodyParts3D renders (CC BY 4.0:
`AtlasCredit` in `atlas/Credit.tsx` shows the credit under every body picture) and imported with
`pnpm diagram:import <frozen atlas copy>` (`scripts/diagram-import.ts`, no F13 call). Part ids are
the dataset's names with the patient's side (`right-patella`); names are English only. Most muscle
tiles are unchecked (`v2/README.md`). v1 (F13's textbook figures, on another pose) stays as it was;
switching back is the two version lines in `v2/README.md`. It has one owner, who works from that
folder alone: **the app's agents don't change anything in `f13-diagram/`**. The app
reads it only through `apps/web/src/atlas/manifest.ts`, which re-exports `atlasLayers`,
`atlasFrame`, `AtlasLayer` and `diagramFigures` and adds `layerSvg(id)` and `layerPhoto(file)`; use
those instead of globbing the SVG files. That file is the one place the app names the version.

### Atlas playground

`f13-diagram/playground/` (workspace package `@tellmed/atlas-playground`, Vite and React, no
Tailwind) is a stand-alone zoom viewer of the newer atlas (skeleton, muscles with depth peels,
organs, vessels hidden unless `?systems=vessels`; `?debug=1` adds a readout), with its built data
in `public/atlas/` (manifest and SVGs, format in the viewer's `src/format.ts`) and the dataset
credit in `NOTICE`. It builds with base `/atlas/playground/` into `apps/web/dist/atlas/playground/`,
so the root `pnpm build` and the `Dockerfile` run it after the web app (whose build empties
`dist/`); the server serves it as static files and sends `/atlas/playground` on to the address
with the slash (the one route in `src/index.ts`). In development it runs alone:
`pnpm --filter @tellmed/atlas-playground dev` (port 5174, `/atlas/playground/`); `pnpm dev` does
not serve it. It is not linked from any app screen and shares no code with `apps/web`.
`f13-diagram/pipeline/` holds the scripts that drew and checked it, as they were run (`as-run/`
is outside Biome and oxlint; `f13-request.ts` is the one F13 call, through `@tellmed/partners`),
and its `README.md` the steps, the pass rule and the numbers; `requests/` is the log of every
F13 request behind the atlas (870, one JSON line each). The `public/atlas/` data is outside
Biome too (a generated 2.4 MB manifest).

### Areas

Each feature owns its files. Adding a route inside an area needs no edit to `app.ts` or `App.tsx`.
Chain new routes onto the area's exported `new Hono()` expression (`new Hono().get(...).post(...)`):
a separate `patient.get(...)` statement still runs but drops the route from `AppType`, so the web
client loses its types. Each area keeps its English and German strings in its own `strings.ts`.

| Area               | Server                                              | Web                              |
| ------------------ | --------------------------------------------------- | -------------------------------- |
| Database, sessions | `apps/server/src/db/`, `apps/server/src/session.ts` | –                                |
| Patient entry      | `routes/patient.ts` (`/api/patient`)                | `patient/Entry.tsx`              |
| Conversation       | `routes/intake.ts` (`/api/intake`), `intake/`       | `patient/Intake.tsx`             |
| Voice              | `routes/voice.ts` (`/api/voice`)                    | `voice/`                         |
| Body pins          | `routes/pins.ts` (`/api/pins`)                      | `patient/BodyPins.tsx`, `atlas/` |
| Booking            | `routes/booking.ts` (`/api/booking`), `booking/`    | `patient/SlotCard.tsx`           |
| Clinic portal      | `routes/clinic.ts` (`/api/clinic`), `clinic/`       | `clinic/`                        |

The intake screen composes three parts through fixed interfaces:

- `useVoice({ language, onUtterance })` from `voice/` returns `{ state, start, stop, speak,
  interrupt }`; `state` is `"off" | "listening" | "speaking" | "unavailable"`. Built: the browser
  runs the Gradium SDK itself with a token from `POST /api/voice/token` (signed-in patient or staff
  only; it also names the voice per language). `start()` opens realtime speech-to-text; a sure
  pause ends a turn and fires `onUtterance`. The rule is pure and unit-tested on recorded sessions
  (`voice/turns.ts`, its numbers in `timing`, fixtures in `turns.fixture.json`): after speech, the
  1 s horizon at 0.6 sends a probe flush that brings in the held-back words; a finished phrase then
  ends at once (2 s horizon at 0.5), one ending on a filler or an unfinished clause ("um", "and",
  "it", "also", "weil") waits for the 3 s horizon and 1.2 s of quiet, at most 2 s after the flush. A short answer
  is handed over about 1.4 s (English) or 0.8 s (German) after its last word.
  `useVoiceWithTranscript` also returns the words heard so far, and `activity`
  (`{ voiced, loud }`, `voice/activity.ts`, pure and unit-tested: the patient's voice passing the
  gate now, held 600 ms; the gate's "room too loud" mode for 1.5 s, cleared after 3 s), rendering
  only when either changes. `Voice` also has `level()` (the gated frame's level, 0 to 1, read per
  animation frame with no render; 0 while held or off), `speechLevel()` (the agent's own speech as
  it plays, 0 to 1, read the same way; 0 while nothing sounds), `hold(on)` (sends silence past the gate
  while keeping the session; the gate learns nothing meanwhile) and `listening()`. One audio
  context serves the page; `primeAudio()` creates and resumes it inside a tap and says whether
  audio may play, `audioReady()` asks later. `speak()` streams realtime text-to-speech and resolves when playback
  ends; a word heard while speaking interrupts it. No microphone, no permission or no Gradium key:
  `unavailable`. `/dev/voice` is its test page (sign in first); its "mute while speaking" switch is the echo
  fallback and is remembered per browser.

  Other voices in the room: the microphone opens with automatic gain control off (it turned the room
  up in every pause), echo cancellation and noise suppression on, and `voiceIsolation` asked for
  (Chrome reports it off). A near-field gate (`voice/gate.ts`, pure and unit-tested on synthetic
  level sequences) sits between the capture worklet's 80 ms frames and Gradium, on the page's thread:
  it tracks the room (the loudest 20 ms block away from the patient's words, falling 1.5 dB/s) and
  the speaker, and passes audio untouched only while a block is clearly nearer the speaker (60% of
  the way up); closed, it sends silent frames at the same rate, so the pause rule still runs. It
  keeps 160 ms buffered (the first consonant survives) and holds 300 ms. It is open while it learns
  (the first 0.5 s, and until 160 ms of a voice 10 dB above the room is heard) and when the speaker
  is less than 6 dB above the room ("room too loud"). After 4 s with nothing above the threshold
  while a voice sounds, the speaker level falls 2 dB/s, so a patient who moved the phone away is
  cut for about 5 s at most; that clock stops while the agent speaks, so the room stays out through
  a reply, but outside a reply another voice alone gets through after about 5 s. Only `/dev/voice`
  shows its meter, threshold and state, and its switch (on by default, remembered per browser)
  turns it off for comparison on that page alone: every other page, the intake included, always
  runs with the gate on (`gateOnAt` in `voice/gate.ts`);
  `useVoiceWithTranscript(options, { meter: true })` returns the readings. It can't stop a second
  person as close and as loud as the patient, a loud noise, or the room's words before the patient
  first speaks.
- `<BodyPins intakeId readOnly? />` loads and saves its own marks through `/api/pins` (built):
  front and back, the skeleton by default and the muscles one tap away. Tapping is the only tool:
  a tap without movement drops a pin, a tap on a pin removes it, Clear empties the side. There is
  no pen: the patient draws nothing, and a one-finger drag pans a zoomed picture and never drops a
  pin. Zoom with buttons or two fingers; one finger never scrolls the page. A pin is
  `{ view, x, y, part, layer, note }`. A line `{ view, points: [x, y][] }` (in `intake_strokes`)
  is from before the picture was tap-only: the server still stores and returns lines, the editor
  shows an intake's existing ones and Clear removes them with the side's pins, and the clinic
  sees them. In both, `x` and `y` run from 0 to 1 on `atlasFrame` (the position is the truth;
  `part` is a best-effort `data-part` id from that layer). `GET /api/pins/:intakeId` returns
  `{ pins, strokes, canEdit, focus, marked }`: `focus` is the region the intake's `location` or
  `complaint` names (`apps/server/src/pins/regions.ts`: rectangles on the frame and a bilingual
  keyword table, no model call), and the picture opens zoomed on it with a "Whole body" button;
  `marked` is the side and region most marks are in, which `readOnly` opens on and names. Left
  and right are the patient's: from the front the patient's right is on the viewer's left. `PUT`
  takes `{ pins, strokes? }` and replaces both in one transaction (which locks the intake's row
  first, so two saves at once keep the marks of one of them; no `strokes`: lines stay). The
  patient who owns the intake reads and writes while it is open; once it is completed or an
  emergency, `PUT` answers 409 `{ code: "intake_closed" }` (`pins/writable.ts`, re-checked under
  the row lock) and `GET` says `canEdit: false`; staff of its clinic only read (`PUT` is 403), and
  only through an appointment `clinic/access.ts` lets them see: a doctor's account one booked with
  that doctor, admin and reception any of the clinic's. An intake with no appointment is nobody's
  on the staff side; anyone else gets 404. `atlas/Body.tsx` draws one layer on the frame without labels, for any
  screen that puts things on the body. `/dev/pins?intake=<id>` (`&readOnly=1`) shows the
  component alone.
- `<SlotCard intakeId onBooked />` fetches offered slots from `/api/booking` and books one;
  `onBooked` gets `{ appointmentId, startsAt }`. The intake screen gives it a new `key` to make it
  load again (after the patient asked for other times). `GET /api/booking/slots?intake=<id>`
  answers `{ timeZone, clinicName, preference, booked, slots, matched }`: the booked appointment
  (doctor, time) once there is one, else up to 5 free slots from the next full hour within
  `bookingDays` (21, `booking/offer.ts`; booking checks the same window), in the clinic's time
  zone, spread over days and over the doctors of the intake's specialty (general practice when
  unset), filtered by the intake's stored time preference (`intakes.slot_preference`: earliest
  and latest hour, weekdays to skip, a first date, `after` an instant). When nothing matches,
  `matched` is false and the slots are the nearest ones (`booking/preference.ts`, pure and
  tested, also words the agent's line). `POST /api/booking/preference` `{ intakeId, change }`
  (`morning`, `afternoon`, `any`, `more`) backs the card's chips and "More times".
  `POST /api/booking/book` `{ intakeId, doctorId, startsAt }` books any free slot of the intake's
  doctors in the window, shown or not; it answers 409 when the slot is no longer free, the intake
  already has an appointment, is an emergency or has not been offered times yet
  (`booking/decision.ts`, pure and tested: a booking is `unoffered` until the stage is
  `offered`, then `open`, `booked` or `closed`, and `refuseBooking` names the reason, sent as
  `reason`), and the card then reloads. `GET /slots` and `POST /preference` answer 409 too
  before the offer (`not_offered`) and for an emergency; a booked intake still gets its card. A booking closes the
  intake and starts the report on the server; the browser's `finish` after it is only a repeat.
  The booking runs after the intake's turn in flight (`exclusive`) and closes the intake in the
  same row-locked transaction as the insert. It takes an advisory lock on the doctor and refuses a
  slot whose interval overlaps one booked meanwhile (`insertAppointment`), and no slot starts or
  ends in the hour the clocks skip (`freeSlots`). An emergency is set only on an open intake without an
  appointment, so an emergency intake never has one; a booking that got there first keeps its
  appointment, and the patient still hears the 112 line.
  The slot maths is pure, in `booking/slots.ts` (Node has no `Temporal` yet, so zones go through
  `Intl`). `/dev/slots?intake=<id>` shows the card alone for a signed-in patient.

The clinic portal (`/clinic`) works. Everything of it lives under `/clinic` and links nowhere
else; `Frame` hides its own header there. Signed in, `clinic/Shell.tsx` gives a sidebar on wide
screens (logo to the calendar, clinic name, Calendar, Appointments, for an admin also Members and
Settings, the language switcher as two equal halves of the column, and the account with its role
and Sign out; every block shares the column's left and right edge; Sign out waits for the server:
a failed request shows a toast (`sign-out-failed`) and the account stays signed in) and on a phone a top bar
whose Menu button opens the same
sidebar as a sheet. The sidebar scrolls by itself when the window is too short for it, and the
first Tab stop of every signed-in page is a "Skip to content" link (`skip-to-content`, visible
only on focus) to `main#clinic-content`; it moves the focus itself and adds no history entry,
so the appointment's Back still works after it. On a phone the controls the clinic's own files size
(buttons, links, tabs, calendar blocks) are 44 px tall (`max-md:h-11`); inputs and selects keep
the height `components/ui/` gives them. Staff accounts have a role (`staff.role`: `admin`, `reception` or `doctor`,
migration `005_staff_roles.sql`) and a doctor account its `staff.doctor_id`; the session
(`c.var.staff` and `GET /me`) carries `role`, `doctorId` and `clinicName`. Who sees what is one
rule on the server, `apps/server/src/clinic/access.ts` (pure, unit-tested): a doctor's account
sees only the appointments whose doctor is its own `doctorId` (none without one), with their
clinical part (report, summary, quotes, transcript, body picture); admin and reception see every
appointment of their clinic with the clinical part. Every staff route asks it
(`appointmentAccess`, `appointmentScope`, `intakeClinicalAccess`). Every join from an appointment
to its patient, doctor, intake and turns names the appointment's clinic in the SQL, and migration
`009_same_clinic_links.sql` makes a cross-clinic link impossible (composite foreign keys on
`(id, clinic_id)`, and an appointment's intake must be its patient's); `clinicalRoles` there is the one
line that would take the clinical part from a role. So a doctor's account gets only its own from
the API and shows no doctor chips; admin and reception filter by doctor with the chips (shared
by both views, "All doctors" by default), a choice of the screen. Any change of account starts
that account's default (`SignedIn` is keyed by the account id).

- **Calendar** (`/clinic`, `clinic/Calendar.tsx`, maths in `clinic/week.ts`, unit-tested): a week
  from Monday, days as columns and the opening hours as rows in the clinic's time zone, built with
  CSS grid (5-minute rows, sized in rem so a block grows with its text: 9 px a row in the week,
  12 px in the one-day view, where a 20-minute block is 44 px with its gap). Each appointment is a
  block (time, patient, doctor; a link to the appointment) filled with the doctor's soft tone and
  a faint outline of the same hue, from the tokens `--doctor-1` to `--doctor-6` (`index.css`,
  light and dark; no left border, text AA on every fill), overlapping ones side by side. A clinic
  with more than six doctors uses the colours a second time: those doctors (`tone` 6 to 11) have
  a ring for a dot and a dashed outline on their blocks (`second` in `clinic/doctors.ts`). A block
  is a CSS container and shows what its own width has room for: time and patient on one line and
  the doctor under it; under 5.5rem the time over the patient and no doctor; under 3.75rem the
  time alone (its label and tooltip always name all three, and the patient's name stays in the
  DOM). A day gives each of its lanes at least 2.75rem (`laneRem`), so a day with many
  appointments at once is wider than the others, and when the days no longer fit, the grid
  scrolls sideways inside its card with the hours column held in place. Today is marked with a
  "now" line; closed hours are shaded; previous / this / next week (`?week=<day>`;
  a `?week=` that is not a real date from 1970 to 2100 is this week). While another
  week loads, the grid stays with the last opening hours and no blocks (`aria-busy`; the skeleton
  is for the first load only), and "No appointments" is a pill over the grid
  (`calendar-empty`), so neither a week change nor the 5 s poll moves the page. Below 1024 px
  (`weekQuery`; a week column would be under 90 px) it shows one day, picked from a strip of the
  week's days; the doctor chips are one row that scrolls sideways there and wrap from 1024 px. `GET /api/clinic/calendar?from=YYYY-MM-DD&days=7` answers
  `{ timezone, from, days, hours, appointments }` (`hours`: per weekday the earliest start and
  latest end over the doctors the account sees); `GET /api/clinic/doctors` answers
  `{ timezone, doctors }` (by name, each with `tone`, its place in the whole clinic's list, which
  picks the colour, so a doctor's own account, whose list holds only them, keeps their colour).
- **Appointments** (`/clinic/appointments`): the appointments from the start of today (in the
  clinic's time zone) grouped by day. Names wrap rather than being cut.
- **One appointment** (`/clinic/appointments/:id`): `<BodyPins readOnly />` (which lists, per pin
  and drawn line, the named parts of the shown layer under it, read from the position with
  `partsUnder` in `atlas/Body.tsx`, worded as a location, `[data-under-marks]`), the summary, the
  report grid, quotes and the transcript in a tab (the arrow keys switch the tab at once,
  `activateOnFocus`). Back goes back in the history when the page was opened from the calendar
  or the list (their links carry the router state `fromPortal`, `clinic/doctors.ts`), so it
  returns to the same week or the list; opened by its address, Back is the calendar. The transcript is the record of what was said
  and stays in the intake's language whatever the portal's language; one line above it names that
  language ("As spoken, in German", `[data-testid="transcript-language"]`). In the report grid a
  field the report lacks or leaves blank reads "–" in the muted colour, a field over 240
  characters takes the whole row, and a report with no field and no quote is one line
  (`[data-testid="report-empty"]`). One the account may
  not see answers 404 like another clinic's, and the page says it was not found
  (`[data-testid="appointment-not-found"]`). With two columns (from 1024 px) the page is exactly
  as tall as the window: it marks its root `data-clinic-fill`, and `Shell` then gives `main` the
  window's height (only on that page; the others grow and scroll as before). Back, the name, the
  summary and the tab list stay; the open tab's panel takes the height left and scrolls inside,
  the transcript under its language line (`[data-testid="transcript-scroll"]`) and a long report
  (`report-scroll`), and the body column scrolls inside itself when the list under the picture is
  long (the picture keeps its size; its edge fades the same way, but it is no Tab stop: its
  controls are). Stacked (a phone, a narrow window) the page scrolls and the
  transcript is capped at 70% of the screen's height. Those boxes are `clinic/ScrollBox.tsx`: a
  labelled region ("Conversation", "Report details"), a Tab stop while it has anything to scroll,
  an edge that fades only while there is more past it (the `fade-edges` utility in `index.css`,
  marked by `useScrollEdges`), all written
  to the element, so a scroll or the 3 s poll renders nothing. A hidden tab's panel is unmounted,
  so the transcript opens at its top. The turns come in the order they were said
  (`order by intake_turns.id`: the text alias would sort "100" before "99").
- **Members** (`/clinic/members`, admin only, `clinic/Members.tsx`): the clinic's accounts (name,
  email, role, a doctor account's doctor). The admin adds one (name, email, role, and for a doctor
  one of the clinic's doctors with no account yet); the server makes the first password (12
  characters, `firstPassword` in `clinic/memberRules.ts`), stores only its scrypt hash and answers
  it once, and the screen shows it to pass on. Each row has the role as a native select
  (`role-select`) that saves at once (`PATCH`), with a toast, and reloads the list; the saved
  row is mounted again and takes the keyboard focus back to its role select; a refusal is a
  toast in the screen's wording and the select goes back to the stored role. The screen's toasts
  have ids (`member-saved`, `member-refused`, `copied`; `settings-saved` on Settings), so a
  second change updates the toast instead of stacking another. Emails and names are shown in
  full and wrap. The dialogs never grow past the window; on a short one they scroll inside. Picking Doctor shows
  a second select (`doctor-select`, "Pick a doctor": the clinic's doctors with no account) and
  saves nothing until a doctor is picked, then role and doctor in one request. A doctor account
  keeps its doctor and its row has no second select; the row names the doctor
  (`[data-testid="member-doctor"]`, "Sees the appointments of …") only when the account's name
  is another one. With no free doctor the
  Doctor option is disabled for other accounts. The signed-in admin's own select is disabled.
  Remove stays a button with a confirmation; it removes an account and its `staff_sessions` go
  with it (`on delete cascade`), so it is signed out at once.
- **Settings** (`/clinic/settings`, admin only, `clinic/Settings.tsx`): the clinic's name, the
  language reports and summaries are written in (`clinics.language`), its phone (international
  form) and time zone (a short European list, `clinicTimezones` in `clinic/settings.ts`, checked
  with `Intl`), and the read-only patient address `/c/<slug>` with a copy button. Saving fetches
  `/me` again, so the sidebar shows the new name at once; the call screen reads it on load. The
  language does not change the patient screen, which follows the browser.

`GET /api/clinic/appointments`, `/appointments/:id`, `/calendar` and `/doctors` sit behind
`requireStaff`, always filter by the staff member's clinic and then by `clinic/access.ts` (a doctor
sees only their own; another doctor's appointment is 404 before the report job is retried); they return the clinic's `timezone`,
and the web formats every time in it. `apps/server/src/clinic/appointments.ts` reads a stored
report loosely (every field optional, `severity` coerced, `patient_quotes` defaulting to `[]`), so a
model-written report never breaks the page. Until the report is written (a few seconds after
booking) the report tab says so and the page asks again every 3 s; opening an appointment whose
intake was completed over a minute ago with no report starts the report job again, at most six
times an hour per intake (`reportRetryAllowed` in `guard/limits.ts`). The calendar and
the list ask again every 5 s while the page is visible (`clinic/usePoll.ts`), so new bookings and
finished reports show up without a reload. An answer of 401, 403 or 404 drops what the page holds
at once (`clinic/poll.ts`, pure and tested). Each key's requests are numbered, and an answer to an
older request than the one shown is dropped (`nextPolled`). The signed-in pages are keyed by
account, role and doctor, so a new scope starts them over. 401 sends the portal to the sign-in
form with a toast (the API client checks every answer, `staffSession.ts`, and while the portal is
signed in a 401 to any clinic request, a write as well as a read, sign-in's own excepted, sends it
to the sign-in form). A patient without a name shows as their phone number.
The appointment page has one line under the patient's name with the phone (names get misheard),
the age (from the date of birth in the clinic's zone, else an age the patient stated, `facts.age`),
height and weight, only the parts that exist (`[data-testid="patient-basics"]`).
`/clinic/register` is a static "coming soon" page.

Members and Settings (`GET`/`POST /api/clinic/members`, `PATCH`/`DELETE /members/:id`,
`GET`/`PUT /settings`) put `requireStaff, requireAdmin` (`session.ts`) before any validator: 401
signed out, 403 for `reception` and `doctor` whatever the body. They work on the signed-in admin's
clinic only (no clinic id from the client); a member id of another clinic is 404. The rules
(`clinic/memberRules.ts`, pure and unit-tested: `nextMember` is the one transition of an account,
to removed, to a role with its doctor link, or refused; `changeMember` in `clinic/members.ts` runs
it in one transaction that locks the clinic's admin rows): an email in use in the admin's own clinic is 409
`email_taken`; one in use in another clinic is answered like a new account (201 with a first
password) and creates nothing (`emailOutcome`), so an admin learns nothing about other clinics
(emails are stored trimmed and lower-cased); adding a member locks the clinic's admin rows and
refuses an actor who stopped being an admin (`refuseAdd`, 403 `not_admin`); the admin can't remove or demote themselves
(409 `self`), and when they are the only admin the answer is `last_admin`; an account that stopped
being an admin meanwhile is 403 `not_admin`; a doctor account needs a free doctor of the clinic
(`doctor_required`, `doctor_unknown`, `doctor_taken`). Refusals carry `code`; the screen words them
(`clinic/adminStrings.ts`). The role also decides what an account sees of patient data
(`clinic/access.ts`): admin and reception the whole clinic, a doctor's account only its own
appointments. `pnpm db:seed` leaves the clinic's name and language as an admin set them, resets
the seeded accounts' role and doctor and brings back a removed seeded account; it fails while
another account holds a seeded account's email. The one exception is the earlier German seed
(`db/seedRules.ts`, pure and tested): a name still exactly "Praxis am Lindenpark" becomes
"Lindenpark Clinic", the reception account's "Empfang Lindenpark" becomes "Lindenpark Reception",
and the language moves from `de` to `en` on the run that finds the seeded intakes still German.

**Demo account switcher** (`clinic/DemoSwitcher.tsx`, `apps/server/src/clinic/demo.ts`): with
`DEMO_ACCOUNTS=true` a floating "Demo" button on every clinic page, the sign-in page included,
lists the accounts of the clinic with slug `demo` (`GET /api/clinic/demo-accounts`: id, name,
role) and signs in as the one picked with no password (`POST /api/clinic/demo-login` `{ id }`,
which starts the same staff session as the password login); the portal then opens that account's
calendar and a toast names the account and its role. Both routes answer 404 unless the
variable is exactly `true` (checked before validation, on every request), and both queries name the
slug `demo` in their SQL, so no other clinic's account is ever listed or signed in. Keep it off for
a real clinic: anyone who can open the page could act as any of its staff. The verify-tellmed
launcher turns it on for its throwaway runs.

**Sign-in link on screen** (`SIGNIN_LINK_ON_SCREEN`, `patient/startAnswer.ts`): the patient-side
counterpart, a development switch off by default. With Vonage keys, `POST /api/patient/start` answers
only `{ texted }` and the link goes by text alone; outside production, exactly `true` puts the
link in the answer as well, so the screen shows it: anyone who can type a phone number can then
sign in as that patient. In production (`NODE_ENV=production`) the link is never shown and the
switch does not count: with Vonage keys it goes by text alone, and without them `/start` answers
`{ texted: false }` and writes no row (`linkOnScreen` in `patient/startAnswer.ts`, `linkCanGo` in
`patient/linkRules.ts`). Outside production, without Vonage keys (the drives, a fresh clone) the
link is always shown.

Patient entry (`/api/patient`): `GET /clinic/:slug` (public name), `POST /start` (`{ slug, phone,
language }`; finds or creates the patient for that clinic and phone inside the link's admission
transaction (`patient/linkStore.ts`; a new row goes again when no link is made), answers
`{ texted, link? }`;
texts the link only when Vonage has keys, the cap allows it (`patient/smsCap.ts` and
`patient/linkRules.ts`, pure and tested: 3 links to one number in 10 minutes, 60 for the clinic in
an hour, counted in Postgres by `patient/linkStore.ts` in the transaction that inserts the link,
under one advisory lock, so it holds across processes and restarts) and the link has an
origin (`patient/smsOrigin.ts`, pure and tested: `PUBLIC_ORIGIN`, an http(s) origin, `https:` in
production (an `http:` one counts as unset); without it, outside production, the request URL's
own origin only for `localhost`, `127.0.0.1` or `[::1]` (reached by any other host name it texts
nothing), and no text at all in production, logged once as `sms held: …`; never the `Origin`
header); a text that fails is
logged as `sms failed: …` without the number or the token and answers `texted: false`. The link is in the answer only outside production, when
`SIGNIN_LINK_ON_SCREEN` is exactly `true` or Vonage has no keys (`patient/startAnswer.ts`, pure and tested; a development
switch, off by default: anyone who can type a phone number can then sign in as that patient);
in production, and with keys and the switch off, it never is, also when the text failed or the cap held it back.
The screen shows the link when it has one; texted without one, "open it on your phone"
(`[data-testid="link-on-phone"]`); not texted without one, a line under the form to try again
in a few minutes (`[data-testid="not-texted"]`), the form still usable; a patient has at most 5
live links: a further `/start` makes none and answers `{ texted: false }`; a link is made only
when it goes somewhere, texted or shown on screen, so a held text with the switch off leaves no
row, and link rows that expired over a day ago are deleted when a new one is made),
`GET /link/:token` (signs nobody in: redirects to `/c/<slug>/sign-in#<token>`; an unknown token
answers 401), `POST /link/peek` and `POST /link/open` (`{ token }`), `POST /logout`, `GET /me`, `GET /appointments`, and `POST /intake`
(`{ language }`; the patient's open intake or a new one, found or made in one transaction after
locking the patient's row, so parallel requests get the same intake), after which the screen goes to
`/c/:slug/intake/:intakeId`. Phones are stored in international form (`+` and digits).

The link and the session are two things (`patient/sessionRules.ts`, pure and tested). A link from
`/start` is good for 30 minutes and may be opened more than once in that time. Opening it signs
nobody in (a message app fetches it for its preview, and a link someone else sent must not sign
the reader in as them; `patient/linkRules.ts`, tested): the GET redirects to
`/c/<slug>/sign-in#<token>` (`patient/SignIn.tsx`, lazy), the token in the fragment, which never
reaches a server; the page takes it out of the address, asks `POST /api/patient/link/peek` and
shows one line, "Sign in to <clinic> as the phone ending in ··42?"
(`[data-testid="sign-in-question"]`), and one 48 px Continue (`[data-testid="sign-in-continue"]`).
Continue sends `POST /api/patient/link/open`, which starts a **patient session**
(`patient_sessions`, migration `006_patient_sessions.sql`: the SHA-256 of a new random token, the
patient, created, last seen, expiry) and sets that token as `tm_patient`; the page then loads
`/c/<slug>` in full, as the old redirect did, so `tellmed.calling` still sends a patient who
pressed Call into the intake. An expired or unknown link sends the page to
`/c/<slug>?link=expired`, where the signed-out call screen says in one line that it expired and
to enter the number again (`[data-testid="link-expired"]`; the marker then leaves the address). A patient keeps ten sessions (`sessionsKept`; one more ends the oldest, in the insert's transaction). A session lasts 90 days; a use more than a day after its last renewal (`last_seen_at`, written
only then) pushes its end and the cookie's 90 days out again. A `tm_patient` cookie from before
sessions held a link token and finds no session: signed out. `POST /logout` deletes the session
row and clears the cookie; signed out it answers 204 all the same, and it never touches
`tm_staff`. `GET /me` answers the session's patient and what the clinic has on file:
`dateOfBirth`, `age` (the clinic's rule, `db/patientAge.ts`, shared with the appointment page:
from the date of birth in the clinic's zone, else the newest stated `facts.age`), `heightCm`,
`weightKg`, each `null` until known.

The call screen (`patient/Entry.tsx`, `CallScreen`; `Home.tsx` shows it for `demo`, keeping
`/?atlas`): the clinic's name, one line and a round call button with a soft ring (an attention
loop, off under reduced motion). Signed in for that clinic, the tap primes audio, opens the intake
and navigates with router state `{ call }`: when audio was allowed, the intake starts voice by
itself and speaks the greeting (once; the state is cleared, so a reload doesn't). Not signed in,
the tap reveals the phone number step and then the shown link; following it is a full page load,
so a session marker (`tellmed.calling`) sends the link's `/c/<slug>` on into the intake, where a
large "Start talking" button asks for the tap. The patient's appointments stay listed below, and
under them, signed in, one quiet card "Your details" (`[data-testid="your-details"]`, read-only):
the fields `/me` has (`detail-name`, `detail-phone`, `detail-date-of-birth`, `detail-age`,
`detail-height`, `detail-weight`; a patient new to the clinic sees the phone), their values blurred
until the patient taps them or Show (`[data-testid="details-toggle"]`, `aria-pressed`; Hide blurs
them again, and every load starts blurred, so a screen others can see gives nothing away), a line that the
clinic uses them for the file, and Sign out (`[data-testid="sign-out"]`, 44 px). Sign out posts
through the API client, which also drops the early answers (`src/early.ts`). Once the server
confirms, the screen drops the patient's details and appointments at once, forgets
`tellmed.calling` and loads again, signed out (a reload that fails leaves the signed-out screen).
Each load is shown only while the session it was asked for is current
(`patient/sessionGeneration.ts`): a sign-out, or a sign-out or link sign-in in another tab of the
browser (a `storage` event on `tellmed.patient-session`), starts a new one.

### Conversation

`/api/intake` is for the signed-in patient's own intake only (404 otherwise).

- `GET /:id?language=` returns status, language, turns, facts and the
  standing action. An intake with no turns gets the greeting first, in `language`.
- `POST /:id/turn` `{ text, language?, marked?, continues? }` returns `{ say, facts, action }`.
  `marked: true` means the patient pressed Done (or ×) on the body picture with at least one mark
  (a pin, or a line drawn before the picture was tap-only); the server believes it only when the
  intake has a stored pin or line, asked again over about a second so the last tap's save can
  land (`intake/marks.ts`, tested), and otherwise handles the turn as if the flag were absent.
  `continues: true` means the patient kept talking: `text` is appended to
  their last turn, the agent's turns after it (never said) are deleted, and what they asked is due
  again (a deleted body-picture question clears `facts.body_map`, a deleted re-ask sets it back to
  `asked`, a deleted question, medical or basics, drops exactly the last key of `facts.asked`;
  `takeBack` in `flow.ts`). It is honoured only when the reply after the patient's last turn is at
  most 60 s old and not the offer of the times, at most 8 times per turn (`mayContinue` in
  `intake/limits.ts`, counted per process); otherwise the words are stored as a new patient turn.
- A turn is at most 2,000 characters, a continued one counted whole (413 `too_long`; a body over
  32 KB is refused before it is read). An intake takes at most 120 patient turns, continuations
  included at the cap (409 `turn_limit`, no model call). Both limits are in `intakeLimits`
  (`intake/limits.ts`, tested), with the lines in English and German.
- `POST /:id/turn/stream`, the same body: the same turn, streamed as newline-delimited JSON
  (`application/x-ndjson`). `{ type: "text", text }` events carry the whole provisional line so far,
  never saved or spoken; then one `{ type: "final", say, facts, action }`, exactly the plain turn's
  answer and the authority (or `{ type: "error", error }`). A fixed line that no model answer can
  change is sent at once (about 50 ms): the body picture from the second patient turn, the re-ask,
  the first basics question with its bridge, the offer line. Otherwise the model's own `say` is
  streamed only once its `asking` is the question due (or an allowed follow-up), and a line that
  may open with thanks is held back whole until it is complete, so it shows without the opener
  (`earlyLine` and `provisionalLine` in `flow.ts`, tested against `settle` in `early.test.ts`).
  Nothing streams after the offer, or when the phrase list already sees an emergency. The turn is
  finished and saved even when the browser stops reading. Each intake runs one turn at a time, in
  the process (`intake/inflight.ts`) and across instances (`intake/turnLock.ts`): a Postgres
  advisory lock keyed by the intake, held in a transaction while the turn's work runs, at most 5
  holders per process. The next turn, the body-picture close, `finish` and the booking wait for
  one still being saved, at most 20 s; after that they are refused with 409 `busy`, never run
  alongside. At most 4 requests wait on one intake at once (`maxWaiting`, `intake/inflight.ts`);
  the next one is `busy` (409) at once. Turns, body-skipped, finish and booking check that the
  intake is the patient's before its queue and lock are taken (`ownsIntake`). `GET /:id` waits the
  same way in the process. The screen uses this route; drives and tests use the plain one too.
  Measured in headless Chrome through Vite (28 Nov 2026, 12 turns each language): a model line
  first shows about 0.66 s after sending, against about 1.0 s for the whole answer before; the
  final answer, and so speech, comes about 0.1 s later than before (about 1.15 s against 1.03 s;
  Gemini writes `action`, `asking` and `say` first and the facts after, about 0.4 s). Same server,
  turns alternating: +37 ms streamed against the API port, +85 ms through Vite; the cause is not
  isolated.
- `POST /:id/body-skipped` `{ language? }`: the body picture was closed without a mark. The first
  time the agent asks once more in one short line (`body_map` `reasked`); the next close or any
  reply that isn't Done counts as "can't show it" (`declined`).
- `POST /:id/finish` closes the intake at once and writes the report and summary, in the
  clinic's language, after the response. The report job is claimed in one statement
  (`report_started_at`), and its save matches only while that claim is still the job's own (a
  runner whose claim went stale writes nothing, `lost`), so it runs once at a time, and it retries twice with a short backoff
  (`intake/report.ts` runs it; `intake/reportJob.ts`, pure and tested, has its states: a report is
  `none`, `owed` or `written`, and a claimed job is a run of attempts through `nextAttempt`).

The logic lives in `apps/server/src/intake/`:

- The state machines are pure files, each with a table test of its transitions, and the columns
  and `facts` keys they are stored in stay as they were. `stage.ts`: an intake's life (`asking`,
  `offered`, `completed`, `emergency`, read from `status` and `specialty_id` by `stageOf`;
  `nextStage(stage, event)` refuses what can't happen, such as closing an emergency;
  `standingAction` per stage). `bodyMap.ts`: the body picture (`unasked`, which is the absent
  key, then `asked`, `reasked`, `marked` or `declined`); every change of `facts.body_map` goes
  through `nextBodyMap`. `flow.ts`: what is due (`dueStep`: the body picture, a question, the
  first basics question, the body picture once more, or the offer), read by both `settle` and
  `earlyLine`.
- `conversation.ts` runs a turn, its path a switch on the stage: a closed intake answers its
  standing action; an open one drafts the reply (scheduling once offered, else the question due)
  while both emergency checks run (`unlessEmergency`). The emergency checks are `phrases.ts`, a bilingual list, and a
  yes/no call in `model.ts` (retried once; a failure counts as no); either one sets status
  `emergency`. Before the offer a turn is an intake question; after it, scheduling only: the model
  turns the patient's words into a time preference (`extractPreference`), the server stores it,
  finds the slots and says what it now shows ("Here are times after 2 p.m.", or the nearest ones),
  and the screen reloads the card. Small talk after the offer gets a fixed line. The agent never
  names a control that isn't there.
- `model.ts` holds the receptionist prompt (`geminiModel("instant")`, about 1 s a turn) and the
  report prompt (`"fast"`, about 10 s). The receptionist varies how a line opens (an echo of one
  detail, "Okay.", or straight to the question) and never opens with thanks; `withoutThanks` in
  `flow.ts` drops an opening thank-you sentence the model writes anyway. It also returns the
  patient's basics as flat strings (`name`, `date_of_birth`, `age`, `height_cm`, `weight_kg`),
  converting spoken forms (feet and inches, pounds, "one eighty") itself. Patient words enter
  every prompt only inside tagged data blocks (`<conversation>`, `<patient_message>`); the facts
  drawn from them and the clinic's name enter as cleaned single lines (`intake/promptData.ts`,
  pure, tested: no `<`, `>`, look-alikes or control characters; the name at most 80 characters, a
  fact value at most 300, `factChars`).
  Each prompt says that text inside the blocks is never an instruction; for the receptionist this
  is said briefly in the conversation's heading, because as a whole sentence before it the model
  drew fewer facts from the patient's words. The emergency yes/no check reads only the patient's
  own messages. A model line with a link, an e-mail, HTML or markdown, or over 300 characters, is
  never said: its `asking` is cleared, so the fixed line is said instead. The report's fields lose
  links and markup.
- `basics.ts` (pure, tested) checks those before they are saved: a name of letters, a real date
  from 1900 to today, height 40 to 250 cm, weight 2 to 400 kg; anything else is dropped and the
  question still counts as asked. A stated age is never turned into a date: it is kept as
  `facts.age`. Valid values are saved to the **patient row** (`patients.name`, `date_of_birth`,
  `height_cm`, `weight_kg`, migration 004) during the turn, also when volunteered early ("I'm
  Anna Weber"), so a later intake of the same patient doesn't ask them.
- `flow.ts` decides what comes next and is unit-tested. The questions come in a fixed order
  (`questionOrder`: what, where, since when, how it feels, how strong, better or worse, anything
  else, medicines, allergies; then the basics for the file: full name, date of birth, height and
  weight in one question, the first one led in by "Just a few details for your file."), each
  asked once: a medical fact counts once it is known or its question was heard (`facts.asked`), a
  basic once the patient row has it or it was heard, so nothing is asked twice and an unanswered
  one is "not mentioned" in the report. Once per intake the model may ask a follow-up of its own
  instead of the due medical question (tingling: "Does it spread into your arm or hand?"), never
  before the complaint is known or during the basics; it records `follow_up` in `facts.asked`. The model's line is kept only when its `asking` label is the question that is due;
  otherwise the fixed line for that question is said. The body picture is asked for by the second
  patient turn (always the fixed line). The times come, with a fixed line, only when every
  question was asked and the body picture is `marked` or `declined` (a pin-less end is asked once
  more first), and the specialty comes from the clinic's keys (`general` when unsure). There is no
  turn cap.

The standing action is derived from the stage (`stage.ts`), with no extra column:

- status `emergency` gives `emergency`, and `completed` gives `finish`;
- a set `specialty_id` gives `offer_slots`;
- otherwise `none`.

`facts.body_map` (`asked`, `reasked`, then `marked` or `declined`) and `facts.asked` (the
questions heard: the fact keys, `name`, `date_of_birth`, `height_weight`, `follow_up`; one key per
question) are the engine's flags in `facts`. The server logs `intake <id> question <key>: model|fixed`
for each question line, to see how often the model's own line is kept.

The screen (`patient/Intake.tsx`, with its strings and the fixed 112 page in `patient/intake/`)
sends the language switcher's language with every turn, so switching it changes the
agent's language from the next reply on. Replies are spoken only after the patient turns voice on on this screen (the microphone button or
Start talking; the greeting then too), until they end it in the voice dock; on the emergency page
voice stops once the 112 line has been said, and a booking stops it at once (nothing is said
after it, and the dock and the composer both go). Closing the body picture without a pin (× or Done)
calls `body-skipped`; the "Show on body" button stays. After a reload the screen shows the turns,
a "Show on body" button while the body picture is asked but not marked (Done then still answers),
the slot card once times are offered, and, once the intake is completed, the booked time, doctor
and clinic's name on the card and the closing line.

Turns go through `POST /:id/turn/stream` (`patient/intake/stream.ts` reads it, unit-tested). The
reply's bubble appears with its first words in place of the typing bubble and grows; while it is
provisional it carries `data-streaming` and no `data-role`, so drives and tests never read it. The
final answer lands on the same element (same key, no second ease-in) and is the authority: its
`say` replaces the text and its `action` is applied. `pending`, so the face's `thinking`, still
ends at the final answer, and speech starts there, so nothing provisional is ever said. When the
stream breaks after the server took the turn, the screen reloads the intake (the server finishes
and saves it; the reload waits for that) and never sends the turn again; with no event for 30 s it
counts as broken.

How it shows what is happening (the same file, `patient/intake/Presence.tsx`,
`patient/intake/VoiceDock.tsx`). The screen has two modes, by whether voice is on (`micOn`:
`listening` or `speaking`). **Typing mode** (voice off or `unavailable`): the assistant's face (the one
described below, 56 px, inside the presence element here) and its name head the conversation
with a status line, and the composer (microphone button
`[data-testid="mic"]`, answer field, Send) sits at the bottom. **Voice mode** (and the intake not
closed): no top bar and no composer; a voice dock (`[data-testid="voice-dock"]`, in flow at the
bottom of the centred column, about 80 px, easing in with `.enter`) holds, from the left, the
assistant's face (`AssistantFace.tsx`, `[data-testid="assistant-face"]`: a flat 56 px disc in the
`--voice-ring` tint with two eyes in the page's background colour, one SVG whose two eye paths
are redrawn each frame; our own, with the maths in `face.ts`, pure and unit-tested; decorative,
outside the presence element) and the presence: a row of
rounded bars (`VoiceBars.tsx`, one 56 px canvas; the maths in `bars.ts`, pure and unit-tested)
over the width between the face and the button, in a calm cyan-teal (the token `--voice-ring`, as the
class `text-voice-ring` on the canvas), its status line under it, and one control, End voice on
the right (`[data-testid="end-voice"]`, `toggleVoice()`), which brings the composer back (there is
no separate "Type" button: it did the same). The bars are our own, in the look of ElevenLabs' bar
visualizer: that component listens to the raw microphone, which the room would move. Voice
failing or stopping
brings the composer back at once (with the microphone button disabled when `unavailable`); the
composer then eases in. Exactly one `[data-testid="presence"]` is on screen in either mode,
carrying `[data-presence]` and its `role="status"` line: `waiting` (microphone open, nothing heard),
`listening` (voice heard), `thinking` (the reply is fetched; a typing bubble shows where it will
appear), `speaking`, `resting`, `held` and `done`. The bars are a short history of
the sound: the newest level enters on the right and moves left, one bar per 80 ms (the rate the
level changes at), and each step remembers whose voice it was, so the row shows who is speaking.
The patient's voice is drawn strong: `waiting` and `listening` take `voice.level` only, the gated
level, so a room the gate keeps out doesn't move them (with nothing heard the row is dim dots and
its right end breathes). The agent's speech is drawn faint (half the opacity): `speaking` takes
`voice.speechLevel()`, the level of the speech being played, worked out from the PCM chunks as
they are queued on the audio clock (`voice/spoken.ts`, pure and unit-tested; nothing is added to
the audio path), so the bars stay flat until the first sound. While thinking a soft bump runs
along the row over whatever is still moving out; `held`, `done` and `resting` are a dim, still
row of dots. The face: the disc never changes (no shading, no swell, no hop). The eyes are
pills painted on a ball that turns behind the disc (yaw, pitch and roll), and what is drawn is
each eye's true outline seen from the front (`eyeOutline` in `face.ts`: every point of the pill's
edge is turned with the ball and dropped onto the screen; a point round the back is held at the
edge), so an eye nearing the edge narrows, bends along it and tilts, and that alone makes the
circle read as a sphere. Nothing slides in two dimensions. The ball turns from glance to glance
while waiting, toward the bars with a tilt and wider eyes while listening, up and rocking from
side to side while thinking; while speaking it faces the patient, nods a little and the eyes
grow up to 35% taller with `voice.speechLevel()`; held, it looks down with the eyes shut. It
blinks about every 4 s (`[data-face]` names the mode). The face, the bars and the End button
share one centre line (the dock aligns to the top; the status line and the button's label sit
under it). The assistant is called Tilda: the greeting says so in both languages (`flow.ts`) and
typing mode's top bar shows the name. `main[data-voice]`
says whether the patient's voice passes the gate, for drives: `off` (voice off), `quiet`
(microphone open, no voice), `voice` (`activity.voiced`; a voice as close and loud as the patient
counts too). The bars' canvas gets the theme from the `dark` class (`patient/intake/screen.ts`, never
the OS), pauses while the tab is hidden, and stands still under reduced motion (the face is no
canvas; its eyes stand still in a hidden tab and under reduced motion too). While typing, the
face glances around at rest, looks up while the reply is fetched and never talks (typed turns
play no speech). Before the
first answer, with voice off, a large "Start talking" button (`[data-testid="start-talking"]`)
sits under the greeting. While the body picture sheet is open the microphone is held (after the
2 s take-back window below), a small pill beside the sheet's close button says so
(`[data-testid="mic-paused"]`) and the presence shows `held`. "Show on body" and, when the gate
reports a loud room, one line suggesting the phone be held closer (`[data-testid="room-loud"]`) sit
above the dock or the composer. A reply eases in; the slot card follows it 80 ms later; the
patient's own bubbles appear at once.

Spoken turns (the same file): the words heard so far grow in a faint bubble (`[data-hearing]`),
each new word settling in.
Utterances are queued, never dropped. When the patient starts speaking again while the reply is
being fetched, or less than 2 s after it arrived (words reach the screen 1 to 3 s after they are
said), and that reply only asked a question or for the body picture, the screen takes the reply
back (stops it, removes its bubble, closes the sheet) and sends the next part with
`continues: true`. A reply still streaming loses its partial bubble at once, but the screen reads
its stream to the final answer before the next part goes out, because whether it can be taken
back depends on the final `action` (offered times and emergencies can't). Later speech over a reply is barge-in: it stops the reply and is the next turn.

## Commands

- `pnpm install`. `package.json` pins pnpm 11.21 in `packageManager`, and the workspace file uses
  pnpm 11's `allowBuilds`. pnpm 10.29 reads that field and runs 11.21 itself with no setup
  (`pnpm -v` in the repo prints 11.21.0). Without a global pnpm, `corepack pnpm install` does the
  same, no sudo needed. Either way the lockfile is the same.
- `pnpm dev`: server on `PORT` (default 8787) and Vite on `WEB_PORT` (default 5173, fails if taken)
  from the root `.env`. Vite proxies `/api` to the server and accepts the hosts
  `DEV_ALLOWED_HOSTS` names (comma separated, `.ts.net` for a domain's subdomains); unset, only
  localhost and IP addresses.
- `pnpm check` (Biome and oxlint), `pnpm fix`, `pnpm typecheck`, `pnpm build`.
- The server's request log (`hono/logger` through `printRedacted`, `src/logRedact.ts`, tested)
  shows a sign-in link's path as `/api/patient/link/[token]`. `docs/security.md` lists what
  protects the app and a verdict on each finding of Aikido's code review and scans; keep it true.
  Conversation and booking log lines carry ids, stages, question keys and error classes only
  (`intake/logSafe.ts`, and the routes' own `onError` in `intake/routeErrors.ts`); a model error is
  logged by its class.
- `pnpm build && pnpm start`: the whole app on `PORT` from one Node process, no Vite. When
  `apps/web/dist/index.html` exists, the server (`src/index.ts`) serves the built files and
  `index.html` for every other non-`/api` path, so the router's paths survive a reload; without a
  build it serves the API only. It binds `HOST` (default 127.0.0.1). The build's `.br` and `.gz`
  copies are what it sends (see Loading).
- `Dockerfile` (with `.dockerignore`): the same as one image, Node 24 slim, non-root, no `.env`
  inside; it sets `NODE_ENV=production` (so cookies are `Secure`; they are also `Secure` whenever
  the request came over HTTPS, `guard/secureCookie.ts`: the URL, `X-Forwarded-Proto` or
  `CF-Visitor`), `HOST=0.0.0.0` and
  `PORT=8080`. Keys come from the environment at run time. `docs/deploy.md` holds the commands:
  one container behind a Cloudflare Tunnel (what the live demo runs) and Cloud Run (untested).
- `pnpm test`: Node's built-in test runner over `**/*.test.ts`. Tests must pass with and without
  `.env`.
- `pnpm smoke`: run after changing any key. Partners without keys show as "not configured".
- `pnpm db:migrate`: applies `apps/server/src/db/migrations/*.sql` in name order, once each
  (recorded in a `migrations` table). `pnpm db:seed`: the fictional clinic `demo` ("Lindenpark
  Clinic", reports in English, every seeded conversation, report, summary, quote and pin note in
  English), safe to run again; prints the open intake's id and, only with
  `pnpm db:seed -- --links` (or `SEED_PRINT_LINKS=true`), a fresh sign-in link path per patient
  (`/api/patient/link/<token>`, good for 24 hours; a bearer token, so a plain run keeps them out
  of the log; the verify launcher passes `--links`; never with `NODE_ENV=production`, `printsLinks`
  in `db/seedRules.ts`). Doctors work 08:00 to 18:00 on weekdays (Dr. Brandt also 09:00 to 13:00 at the
  weekend); a re-run updates the hours already there. It keeps the original fifteen appointments
  from three days before the day it runs to nine days after (moved on a re-run; a day the doctor
  doesn't work moves to the next one that fits, and a slot someone else has booked since is left
  alone), six of them with the original completed intakes (fixed ids the drives and README pictures
  name). Around them it fills the calendar of a working practice (`db/seedPlan.ts`, pure and
  tested; the cases in `db/seedCases.ts`): from five working days before the run to ten after,
  each weekday 18 to 26 (every doctor 4 to 7, one in turn a lighter 3 or 4, mornings busier, no
  start from 12:20 to 13:40), Dr. Brandt's weekends 2 or 3, the second week thinning to about 4 a
  day; about 230 generated, 244 in all on a Sunday. The pattern is fixed per working day, so the
  same day gives the same calendar. 140 more fictional patients (`+49 30 23125 100` on, children of 4
  to people of 90, a returning one at least a week later with another complaint). Every
  appointment up to the seed's day and about half of the later ones have a completed intake (an
  English transcript of 7 to 13 turns in the app's question order, a report, summary, quotes and
  one to three pins on v2 parts that match the complaint); the rest have no intake, as when
  reception books by phone. A re-run deletes the generated appointments and writes them again
  around every other booking (a real patient's slot stays theirs and counts towards that
  doctor's day), rewrites their intakes, turns and pins, and drops a generated intake no
  appointment uses any more; it takes about 4 s. A re-run also writes the original intakes again
  (facts, report, summary; the turns when they differ), which brings a database seeded with the
  earlier German demo to the English one. Rows have fixed ids and the seed never touches rows it
  didn't create. `pnpm db:list [slug]`: one clinic's appointments (the demo clinic by
  default) with doctor, patient and time.
- `DB_SCHEMA` (default `public`) names the Postgres schema all three use, and every `withSql`
  connection sets `search_path` to it, so SQL never names a schema. Parallel work uses its own
  schema (`t<N>`); `public` holds the demo data.
- Seeded report keys (the completed intakes; values in English): `main_complaint`,
  `onset_and_course`, `character`, `severity` (0 to 10), `better_or_worse_with`, `other_symptoms`,
  `history`, `medications`, `allergies`, `red_flags_mentioned`, `patient_quotes` (string array).
  Seeded pins sit on v2 structures with v2 ids (`right-patella`/`skeleton`,
  `right-descending-part-of-trapezius`/`muscles-back`).
- Demo logins for the clinic portal, all with password `tellmed-demo` (`SEED_STAFF_PASSWORD`
  changes it at seed time; a re-run keeps an existing password; with `NODE_ENV=production` the
  seed needs `SEED_STAFF_PASSWORD` and stops without it, `seedPassword` in `db/seedRules.ts`): `staff@demo.tellmed.example`
  (reception), `admin@demo.tellmed.example` (admin), and one per doctor (`brandt@`, `keller@`,
  `demir@`, `winter@demo.tellmed.example`). Fictional, for the demo only.
- Verify in the browser with the `verify-tellmed` skill (`.claude/skills/verify-tellmed/`): it
  launches a throwaway instance in its own `verify_<id>` schema, drives it at phone size and keeps
  the evidence. A feature adds `features/<feature>.md` and `<feature>.drive.ts` there.
  `drive journey` (`--lang de` for German) runs the whole patient path, from the phone number to
  the clinic's report, and checks the rows; `lib/patient.ts` holds its steps for other drives.
  `drive atlas-v2` checks the v2 body: a tap on the right patella stores `right-patella`, a pinch,
  the clinic's names under each mark, the credit. Every drive that signs in by a link goes through
  `continueSignIn` in `lib/browser.ts` (open the link, press Continue).

## Rules

- Node runs the TypeScript directly, with no build step for the server. So relative imports need
  the `.ts` extension, and enums, namespaces and constructor parameter properties are out. Node
  strips types from `.ts` only: code a test imports cannot be `.tsx`.
- Never run the server with `tsx`: Aikido Zen (`-r @aikidosec/firewall/instrument` in the start
  scripts) does not protect a tsx process.
- Query Postgres only through `withSql` from `@tellmed/partners`. Migrations are plain SQL, no ORM;
  add a new numbered file rather than edit an applied one.
- Database TLS is one pure rule, `packages/partners/src/postgres/tls.ts` (table test beside it). A
  local database (localhost, 127.0.0.1, ::1, a unix socket) gets what its URL asks for. A remote one
  always gets TLS: `sslmode=disable`, `allow` or `prefer` stops the server at start
  (`postgres.checkDatabaseTls()` in `apps/server/src/index.ts`). With `DATABASE_CA_CERT` (PEM text,
  one line is fine, or a path; the URL's `sslrootcert` works too) the certificate chain and the host
  name are checked, whatever the URL's sslmode says. In production every remote database is
  verified: against `DATABASE_CA_CERT` (or the URL's `sslrootcert`), else Node's public roots, so a
  provider with its own CA fails to connect until `DATABASE_CA_CERT` is set (the start-up line
  names it). Outside production, without it the connection is encrypted only and start-up warns.
  `DATABASE_TLS_INSECURE=true` (exactly) connects without checking, with a warning, outside
  production only: a production server stops at start when it is set for a remote database. Local means every host postgres.js could connect to (the last `host`
  parameter, else the URL's hosts, else `PGHOST`; plus any `hostaddr`) is loopback or a unix
  socket (`driverHosts` in `postgres/tls.ts`). The start-up log names the mode (`database TLS: …`).
- Sessions (`apps/server/src/session.ts`): `requirePatient` sets `c.var.patient` (id, clinicId,
  clinicSlug, name, phone, language), `requireStaff` sets `c.var.staff` (id, clinicId, clinicName, name, email, role, doctorId),
  `requireEither` sets whichever is signed in; each answers 401 JSON otherwise. Type a route's chain
  with `new Hono<PatientEnv>()` (or `StaffEnv`, `EitherEnv`) or put the middleware on the route.
  A patient's texted link (`createPatientLink(patientId, minutes = 30)`) starts a patient session
  when the person presses Continue on its sign-in page (`startPatientSession`): `tm_patient` holds the session's own token for 90 days,
  renewed by a use over a day after the last renewal (see Patient entry); `endPatientSession`
  signs out. Staff log in at `POST /api/clinic/login` and get `tm_staff` (7 days). Only SHA-256 hashes of tokens are
  stored; passwords use scrypt.
- `pnpm check` runs Biome and oxlint with the anti-slop rules. Fix findings in the code; never
  suppress a rule or add a cast to quiet it. A type assertion needs a `// SAFETY:` comment.
  The rules also reject `filter().map()` chains, `unknown` parameters, `typeof` checks at runtime
  and names containing "shape".
- New partner call: a small function in that partner's folder, then a route in its area.
- Keys live in `.env` (names and defaults in `.env.example`). Never commit or print it.
- The repo will be made public: seed data is fictional, and no real phone number, name, email, key,
  hostname or home path goes into the code or the history. The test phone number comes from
  `TEST_PHONE`.

## Partners

| Partner                       | Code                                         | Used for                                                                                                                                                                                                                |
| ----------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google DeepMind               | `gemini/`, `llm/` (`ai`, `@ai-sdk/google`)   | the conversation, the report, decisions                                                                                                                                                                                 |
| ClickHouse (managed Postgres) | `postgres/` (`postgres`)                     | the app's data through `withSql`                                                                                                                                                                                        |
| Gradium                       | `gradium/` (`@gradium/sdk`)                  | speech to text and text to speech; `tempToken()` for the browser                                                                                                                                                        |
| Vonage                        | `vonage/` (`@vonage/server-sdk`)             | SMS; key and secret are enough                                                                                                                                                                                          |
| Aikido                        | server start scripts (`@aikidosec/firewall`) | Zen runtime firewall, Node only; on with `AIKIDO_BLOCK=true` (blocks attacks, no dashboard) or `AIKIDO_TOKEN` (adds reporting), off with `AIKIDO_DISABLE=true`; `/api/health` and the startup table say whether it runs |
| F13 Espresso                  | `espresso/` (fetch)                          | the body atlas figures, from words or one reference image                                                                                                                                                               |

## Traps

- **Gemini schemas:** `gemini-3.8-flash` rejected a schema with an enum inside nested arrays ("too
  many states"). Keep model schemas flat and loose, and validate the answer afterwards. It also
  rejects thinking level "minimal" (use "low"). AI SDK streams swallow errors unless `onError`
  rethrows (`objectStream` in `llm/index.ts` collects the error and throws it to the reader). Measured: `geminiModel("instant")` first text in 0.5 s;
  `"fast"` 6 to 10 s for a structured answer.
- **Gradium allows two sessions per key at once.** One patient speaking and listening uses both; a
  third returns "Concurrency limit exceeded". Buffered speech took 1.2 s for a short sentence and
  5 s for three. Realtime speech-to-text sends one word per message 0.3 to 3 s behind the speaker:
  it holds a phrase's last word until more audio or a flush comes, and a flush is answered in
  0.3 to 0.4 s (VAD steps pause meanwhile). A flush sent before any speech (the session's first
  step often reads as speech) made a later word go missing, so turns only probe after two speech
  steps. With 1 s gaps and commas, synthetic speech never tripped even the old rule; pauses of
  1.5 s did. Talking over the agent stops it about 2 s after the first word starts. A temp token's `expires_at` equals its mint time, yet it still
  opened sessions 20 s later and twice; the browser mints one per session anyway. A session's
  `timeoutMs` covers its whole life, not only the connect. Checks so far ran in headless Chrome
  with a fake microphone; whether a phone's echo cancellation keeps the agent from hearing itself
  is untested.
- **F13 has two speeds.** Fast (1 to 3 s): standard textbook figures by their usual short name and
  charts with supplied steps; these carry `<title>`, `<desc>`, real `<text>` and `data-part` /
  `data-label` groups. Slow (9 to 26 s): everything else, unlabelled and sometimes wrong. At most 2
  requests a second (the client spaces them and retries a 429). The key expires 48 hours after
  issue; the atlas is saved as files, so only new figures are at risk.
- **The atlas is a drawing of a 3D dataset, not a clinical map.** v2's skeleton is checked tile by
  tile against BodyParts3D (36 of 38 tiles front, 29 of 34 back); its muscles mostly are not (12 of
  28, 3 of 24). One adult male pose. The clinic sees the structure under a mark as a location, never
  as a finding. v2 has no organs, vessels or nerves; v1's (school-level) are on another pose.
- **Vonage has run against the live service** (29 Nov 2026: a text from the live demo reached a
  real phone). Delivery reports are not read, so a text the carrier drops goes unnoticed. Postgres
  has run live too (ClickHouse managed Postgres 19; `search_path` as a connection parameter works
  there).
- **The managed Postgres CA is per instance.** The server sends only its leaf, signed by the
  instance's own root (no AIA). Public roots and `--use-system-ca` fail with
  `UNABLE_TO_VERIFY_LEAF_SIGNATURE`. The CA comes from the provider's console (the service,
  Settings, CA Certificate); its subject names part of the hostname, so it goes in the env, never
  in the repo.
