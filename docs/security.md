# Security

TellMed uses Aikido four ways: the Zen runtime firewall runs inside the live server in blocking
mode, the AI code review read the repository, the domain scan checks the live site
(`https://tellmed.mlmaster.dev`), and an image scan checked the production container. They
reported 76 findings: 45 from the AI review and 31 from the scanners (22 of those are one false
alarm in developer scripts). Below they are 53 rows: 29 fixed with a test that proves it, 4 reduced
with a test, 9 changed and checked another way, 6 by design (for three reasons), 2 not fixed,
2 false alarms and 1 that does not apply.

Aikido's dashboard shows only counts; this page says what each finding was and what was done. The
AI review read an older copy of the code. Every verdict here was checked against `main` at
`ada737c`, where `pnpm test` runs 368 tests, all passing. Test paths are under `apps/server/src/`
unless they start with another folder. Severities are the ones Aikido gave the finding's group.

## What Aikido found and what we did

Verdicts: **Fixed** means a test on `main` proves it. **Reduced** means a test proves the change,
but the abuse is bounded, not ruled out (texting a typed number is how sign-in works; a prompt can
always be argued with). **Changed** means the code changed and was checked another way, named in
the row. **Not fixed** rows are explained further down.

### Sign-in and sessions

| Finding (Aikido's words)                                                                                  | Severity | Verdict   | How                                                                                            | Proof                                                                                                                     |
| --------------------------------------------------------------------------------------------------------- | -------- | --------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Unauthenticated patient-start endpoint issues a live patient login token                                  | Critical | Fixed     | With SMS keys the link goes only by text, never in the answer                                  | `patient/startAnswer.test.ts`, [#8]                                                                                       |
| Unvalidated Origin leaks passwordless patient tokens through SMS links                                    | High     | Fixed     | The texted link's origin is `PUBLIC_ORIGIN`, never a request header                            | `patient/smsOrigin.test.ts`, [#8]                                                                                         |
| Login CSRF via token-only patient magic-link GET misattributes victim-entered health data                 | Medium   | Fixed     | A GET of the link signs nobody in; a page names the clinic and asks for Continue (a JSON POST) | `patient/linkRules.test.ts`, [#15]                                                                                        |
| Unauthenticated `/api/patient/start` requests persist unbounded patient-link rows before admission checks | Medium   | Fixed     | No row past 5 live links per patient, none for a held text; old rows are deleted               | `patient/linkRules.test.ts`, [#15]                                                                                        |
| SMS cap can be bypassed across processes or instance restarts                                             | Medium   | Changed   | Counted in Postgres in the insert's transaction, under one advisory lock                       | Rule: `patient/smsCap.test.ts`, `patient/linkRules.test.ts`; across processes: a live run of 10 at once (3 texted), [#15] |
| Unauthenticated patient-start permits arbitrary clinic-branded SMS delivery                               | Medium   | Reduced   | 3 texts per number in 10 min, 60 per clinic in an hour, 120 starts per address in 10 min       | `patient/smsCap.test.ts`, `guard/limits.test.ts`, [#12], [#15]                                                            |
| Unauthenticated patient sessions permit repeated model-backed work and resource exhaustion                | Medium   | Reduced   | Each intake's turns are capped; writes are limited per address                                 | `intake/limits.test.ts`, `guard/rateLimit.test.ts`, [#12], [#13]                                                          |
| Any patient or staff session can obtain unmetered Gradium browser credentials                             | Medium   | Changed   | 120 speech tokens per session in 10 min                                                        | The limit table: `guard/rateLimit.test.ts`; the route using it: not in a test, [#12]                                      |
| Authenticated users can exhaust the shared Gradium realtime-session capacity                              | Medium   | Not fixed | See "Not fixed, and why"                                                                       | –                                                                                                                         |

The sessions themselves: a link from the text is good for 30 minutes and starts a session of its
own (the link's token is never the cookie, `patient/sessionRules.test.ts`, [#11]). Patient, staff
and link tokens are random and stored only as SHA-256 hashes; staff passwords use scrypt. Cookies
are `HttpOnly`, `SameSite=Lax` and `Secure` in production.

### Conversation and booking

| Finding (Aikido's words)                                                                           | Severity | Verdict   | How                                                                                                 | Proof                                                                                |
| -------------------------------------------------------------------------------------------------- | -------- | --------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Booking endpoint allows appointment creation before an intake is offered                           | Medium   | Fixed     | Slots, preference and booking answer 409 `not_offered` before the offer                             | `booking/decision.test.ts`, [#8]                                                     |
| Patient-controlled `marked` flag bypasses body-map completion validation                           | Medium   | Fixed     | Done counts only when the intake has a stored mark                                                  | `intake/marks.test.ts`, [#8]                                                         |
| Stale report workers can overwrite newer clinical reports after lease expiry                       | Medium   | Fixed     | The save matches only the runner's own claim; a stale runner writes nothing                         | `intake/reportJob.test.ts`, [#13]                                                    |
| Timeout permits overlapping turns, but does not create a security violation                        | Medium   | Fixed     | After the 20 s wait a turn is refused (409 `busy`), never run alongside                             | `intake/early.test.ts`, [#13]                                                        |
| Authenticated patient can grow an intake transcript without a cumulative resource limit            | Medium   | Fixed     | 2,000 characters a turn, 120 patient turns an intake                                                | `intake/limits.test.ts`, [#13]                                                       |
| Intake can be closed and reported before an in-flight turn is saved                                | Medium   | Changed   | `finish` waits in the intake's turn queue                                                           | The queue: `intake/early.test.ts`; `finish` through it: not yet in a test, [#13]     |
| Cross-instance concurrent turns can append a reply after emergency escalation                      | Medium   | Changed   | A Postgres advisory lock per intake, across instances                                               | A live run with two processes (the second got `busy` after its 1 s limit), [#13]     |
| Concurrent emergency classification can leave an appointment attached to an emergency intake       | Medium   | Changed   | The booking closes the intake in its locked transaction; an emergency is set only on an open intake | Stage rules: `intake/stage.test.ts`, `booking/decision.test.ts`; no race test, [#13] |
| Detached report generation may be lost after the HTTP response                                     | Medium   | Changed   | The booking closes the intake with its insert; a lost job restarts when the appointment is opened   | Read through, no test; there is no sweep at start-up, [#13]                          |
| Clinic-name input crosses the trusted receptionist prompt boundary                                 | Medium   | Fixed     | The name enters on one line, at most 80 characters, no delimiters                                   | `intake/promptData.test.ts`, [#13]                                                   |
| Patient-controlled prompt injection can suppress emergency escalation                              | Medium   | Reduced   | The yes/no check reads only the patient's messages, in tagged blocks; the phrase list runs first    | `intake/promptData.test.ts`; live: 7 of 7 cases, three runs, [#13]                   |
| Patient-controlled intake text can prompt-inject receptionist, triage, and clinician-report models | Medium   | Reduced   | Patient text only inside data blocks; a model line with a link or markup is not said                | `intake/promptData.test.ts`, [#13]                                                   |
| Context-blind emergency substring matching lets a patient force an emergency lockout               | Medium   | Not fixed | See "Not fixed, and why"                                                                            | –                                                                                    |

### Clinic access

| Finding (Aikido's words)                                                                              | Severity | Verdict             | How                                                                                          | Proof                                                                 |
| ----------------------------------------------------------------------------------------------------- | -------- | ------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Clinic staff can read body-map data for unbooked intakes                                              | High     | Fixed               | Staff read marks only through an appointment they may see                                    | `clinic/access.test.ts`, [#16]                                        |
| Admin operations are not revalidated after staff revocation                                           | High     | Fixed               | The role is read per request; adding a member rechecks the actor under the admin lock        | `clinic/memberRules.test.ts`, [#16]                                   |
| Clinic appointment detail can disclose a foreign clinic's intake data through an unscoped intake link | Medium   | Fixed               | Every join names the appointment's clinic; composite foreign keys forbid a cross-clinic link | `clinic/appointments.test.ts`, migration 009, [#16]                   |
| Cross-clinic staff email enumeration and global address reservation                                   | Medium   | Fixed (enumeration) | Another clinic's email answers like a new account and creates nothing                        | `clinic/memberRules.test.ts`, [#16]; the reservation stays, see below |
| Clinic UI retains patient data after staff authorization is revoked                                   | Medium   | Fixed               | A 401, 403 or 404 drops the page's data; 401 goes to sign-in                                 | `apps/web/src/clinic/poll.test.ts`, [#16]                             |
| Malformed `week` query can crash the clinic portal for a signed-in staff member                       | Medium   | Fixed               | Anything not a real date shows this week                                                     | `apps/web/src/clinic/week.test.ts`, [#8]                              |
| CSRF can trigger external report generation from the appointment-detail GET                           | Low      | Fixed               | Cross-site requests with a session cookie, and cross-site writes, are refused (403)          | `guard/crossSiteGuard.test.ts`, `guard/crossSite.test.ts`, [#12]      |

Who sees what is one pure function, `clinic/access.ts`: a doctor's account sees only its own
appointments; admin and reception see their clinic's. The clinic always comes from the session,
never from the client.

### Headers, CSP and transport

| Finding (Aikido's words)                                                | Severity | Verdict | How                                                                      | Proof                                                                                                                           |
| ----------------------------------------------------------------------- | -------- | ------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| Content Security Policy (CSP) header not set                            | Critical | Fixed   | An enforced CSP on every answer                                          | `csp.test.ts`, [#3]; cleared by the domain rescan                                                                               |
| HSTS header is missing                                                  | High     | Fixed   | `max-age=31536000` in production                                         | `securityHeaders.test.ts`, [#1]; cleared by the rescan                                                                          |
| Missing Anti-clickjacking header                                        | Medium   | Fixed   | `X-Frame-Options: DENY`, `frame-ancestors 'none'`                        | `securityHeaders.test.ts`, [#1]; cleared by the rescan                                                                          |
| CSP config allows inline CSS                                            | Low      | Fixed   | `style-src 'self'`; sonner's run-time `<style>` ships as a file          | `csp.test.ts`, `apps/web/build/sonnerStyles.test.ts`, [#14]; Aikido still listed it at 11:25, pending a rescan of the new build |
| DATABASE_URL can disable TLS for remote Postgres connections            | Medium   | Fixed   | A remote host without TLS stops the server at start                      | `packages/partners/src/postgres/tls.test.ts`, [#17]                                                                             |
| Production Postgres connections do not authenticate the database server | Critical | Fixed   | The live server checks the chain and host name against the instance's CA | `postgres/tls.test.ts` (in `packages/partners`), [#17]; live: verified connection, wrong host refused                           |
| Image scan: two system packages behind on fixes                         | –        | Changed | The image's last stage runs `apt-get upgrade` at build                   | `Dockerfile` line 30, [#1]                                                                                                      |

### Logs and errors

| Finding (Aikido's words)                                                       | Severity | Verdict | How                                                                                   | Proof                                                         |
| ------------------------------------------------------------------------------ | -------- | ------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Reusable patient bearer tokens are written to request logs                     | Medium   | Fixed   | The log shows `/api/patient/link/[token]`                                             | `logRedact.test.ts`, [#8]                                     |
| Patient-derived clinical dialogue is written to server logs                    | Medium   | Fixed   | Logs carry ids, stages, question keys and error classes; errors answer in fixed words | `intake/logSafe.test.ts`, `errorAnswer.test.ts`, [#13], [#18] |
| Database seeding logs live patient bearer tokens                               | Medium   | Changed | `pnpm db:seed` prints links only with `--links`                                       | By hand, [#15]                                                |
| db:list dumps all clinics' appointment data to stdout without clinic filtering | Medium   | Changed | `pnpm db:list [slug]` lists one clinic, `demo` by default                             | By hand, [#15]                                                |

### Scripts and repository

The first four are build-time tools, never run by the server. The last three are scanner findings
on developer tools, a constant in the code and the GitHub account.

| Finding (Aikido's words)                                                                        | Severity | Verdict        | How                                                                                                                   | Proof                                  |
| ----------------------------------------------------------------------------------------------- | -------- | -------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Symlink bypasses reference-image directory containment                                          | Medium   | Fixed          | Every path is resolved with `realpath` and must stay in its folder                                                    | `scripts/diagram/paths.test.ts`, [#16] |
| Unvalidated diagram version enables path traversal across diagram tooling                       | Medium   | Fixed          | A version must match `v<number>`                                                                                      | `scripts/diagram/paths.test.ts`, [#16] |
| The reference-size limit is enforced only after the whole file is read                          | Medium   | Fixed          | The size is checked with `stat` before the read                                                                       | `scripts/diagram/paths.test.ts`, [#16] |
| Diagram generation follows attacker-controlled output symlinks                                  | Low      | Fixed          | An output that links outside its folder is refused                                                                    | `scripts/diagram/paths.test.ts`, [#16] |
| Potential file inclusion attack via reading file (22, in the browser-check and diagram scripts) | Medium   | False alarm    | Developer tools reading paths from their own arguments; the diagram scripts now also keep paths in their folder (#16) | –                                      |
| Detected a Generic API Key (2, in `memberRules.ts`)                                             | High     | False alarm    | The first-password alphabet, not a key                                                                                | –                                      |
| GitHub organization should enforce an IP allow list                                             | Medium   | Not applicable | A personal account, not an organisation                                                                               | –                                      |

## By design, with the reason

Six findings describe what the product does. They come down to three things.

- **The patient's words go to Gemini and Gradium.** Gemini runs the conversation and writes the
  report, and Gradium turns speech into text and back; that is the product (three Gemini findings,
  and "Warm-up microphone frames are intentionally sent to Gradium"). The keys stay on the
  server: the browser gets a short-lived speech token, only when signed in. Every prompt carries
  the patient's text as data inside tagged blocks, never as instructions.
- **The Demo account switcher** ("DEMO_ACCOUNTS permits intentional passwordless impersonation of
  the fictional demo clinic"). With `DEMO_ACCOUNTS=true` anyone can sign in as a staff account of
  the fictional clinic `demo` with no password, so the jury can look around the clinic portal.
  Both routes answer 404 unless the variable is exactly `true`, and both queries name the slug
  `demo` in their SQL. It is off by default.
- **A microphone hears the room** ("The microphone gate can pass bystander speech and noisy-room
  audio to the intake"). The near-field gate keeps most other voices out, but not a second person
  as close and as loud as the patient, a loud noise, or the room before the patient first speaks.
  `AGENTS.md` lists these limits.

## Found by our own stress test

We stress-tested and attack-tested a production build of `5193403` (before [#13] to [#17]), with
Zen in blocking mode, on its own schema and with no SMS keys. Zen blocked nothing in that run: it
blocks only a payload that changes a query, and none did.

What held:

- 106 access checks, 0 surprises: patient against patient, the three staff roles, a second
  clinic, every route signed out, removed and demoted accounts.
- 20 of 20 same-slot booking races had exactly one winner.
- Markup stored in every field the clinic and the patient see was shown as text and never ran.
- No path trick served a file outside the build. No open redirect.

What broke and was fixed:

| Defect                                                                                                  | Fix                                                                         | Proof                                                                |
| ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| A 500 carried Postgres's own message (a NUL byte, an out-of-range date), also on routes with no sign-in | `400 invalid input` or `500 internal error`; the full error goes to the log | `errorAnswer.test.ts`, [#18]                                         |
| A body that is not JSON answered 500                                                                    | 400                                                                         | `app.test.ts`, [#18]                                                 |
| No body limit: 40 MB to the login was read whole (7.3 s)                                                | Over 1 MB is 413 before it is read                                          | `app.test.ts`, [#18]                                                 |
| API answers had no `Cache-Control`                                                                      | `no-store` on every `/api/*` answer                                         | `app.test.ts`, [#18]                                                 |
| Two pins saves at once mixed their marks                                                                | The intake row is locked first                                              | Live run: mixed 5 of 5 before, 0 of 5 after; no database test, [#18] |
| `CF-Connecting-IP` was believed from any client, so a made-up value got a fresh rate limit              | Believed only when `CLIENT_ADDRESS_HEADER` names it                         | `guard/limits.test.ts`, `guard/rateLimit.test.ts`, [#19]             |

Found by the same test and fixed after it:

| Defect                                                                                     | Fix                                                    | Proof                                                                                   |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| One sign-in link started a session on every open (748 rows in one run)                     | A patient keeps ten sessions; one more ends the oldest | Live run: 15 opens leave 10 rows, the first cookie answers 401; no database test, [#22] |
| A hung model call held its intake: turns, finish and booking answered `busy` while it hung | Every model call is given up after 60 s                | Live run with a 40 ms limit: the call rejects, a streamed one ends; [#24]               |
| A slow request body held its connection for 300 s (Node's default)                         | A request has a minute to arrive, body included        | Live run: a trickled login body gets 408 after 73 s; [#26]                              |

Load on one Node process, managed Postgres, 20 connections for 15 s:

| Route                              | req/s | p50   | p99   | Errors |
| ---------------------------------- | ----- | ----- | ----- | ------ |
| `/` (the page)                     | 7161  | 2 ms  | 8 ms  | 0      |
| `/api/health`                      | 7005  | 2 ms  | 6 ms  | 0      |
| `GET /api/clinic/calendar`         | 581   | 33 ms | 46 ms | 0      |
| `GET /api/clinic/appointments/:id` | 420   | 47 ms | 72 ms | 0      |
| `GET /api/patient/me`              | 640   | 31 ms | 37 ms | 0      |

A 5-minute soak (50 staff polling the calendar every 5 s, 20 patients) gave 0 errors in 6,682
requests, p95 43 ms, and memory flat for the last 2 minutes. 30 patients typing 3 turns each at
once: 90 of 90 answered, p95 1.5 s.

## Not fixed, and why

- **A process lets five turns hold the turn lock at once.** The rest wait in rounds of about
  1.2 s, so about 80 turns at the same moment would reach the 20 s wait and get `busy`. Raising
  it needs a bigger database pool.
- **The shared speech capacity.** The Gradium key allows two sessions at once, and one speaking
  patient uses both. The token limit bounds what one session takes, not the capacity.
- **The emergency phrase list matches words without context**, so a patient can send their own
  intake to the 112 page. We keep it: a false emergency page is safer than a missed one, and it
  only affects that patient's own intake.
- **Staff emails stay unique across clinics**, because sign-in is by email alone. An admin learns
  nothing from adding one (see above), but may notice that the new row is missing.
- **Not run as a race test:** a turn landing while `finish` runs. Since [#13] both go through
  the same queue and lock (`intake/early.test.ts` covers the queue in one process).

## What the review did not cover

The AI review's findings name files in `apps/server`, `packages/partners`, `apps/web` and
`scripts/diagram`. None name `f13-diagram/` (the body pictures, their prompts and the scripts that
drew them: build-time tools and data, not served) or the other files in `scripts/`. The scanners
looked at the live site, the repository's secrets and code patterns, the GitHub account and the
image.

## Second review, on the fixed code

Run on commit `ada737c`; results are added below when it finishes.

## What protects the app

- **Zen runtime firewall.** Aikido's Zen runs inside the Node server (`-r
  @aikidosec/firewall/instrument` in the start scripts). With `AIKIDO_BLOCK=true`, which the live
  demo sets, it blocks SQL injection, path traversal, SSRF and shell injection attempts as they
  happen. `/api/health` says whether it runs.
- **Response headers on every answer** (`securityHeaders.ts`, tested): no MIME sniffing, no
  framing by another site (`X-Frame-Options: DENY`, `frame-ancestors 'none'`), the referrer cut to
  the origin, and HSTS for a year in production. Every `/api/*` answer also carries
  `Cache-Control: no-store`.
- **An enforced Content-Security-Policy** (`csp.ts`, tested): scripts only from the app's own
  origin and the built page's inline scripts by SHA-256 hash; styles only from the app's own
  origin (`style-src 'self'`: no `<style>` element or `style` attribute in markup); no eval, no
  frames, no objects, no other hosts except the speech service's WebSocket.
- **A cross-site guard and rate limits** (`guard/`, tested). A request with a session cookie from
  another site, and any cross-site write, is refused with 403. Sign-in starts, staff logins
  (8 failed ones per address and email), demo logins, speech tokens and all other writes have a
  limit per 10 minutes. The client's address comes from a proxy header only when
  `CLIENT_ADDRESS_HEADER` names it. The limits are kept in each process's memory.
- **Bounded requests and plain errors.** A body over 1 MB is refused before it is read; an
  intake's turns are limited in length and number. An error no route handled answers
  `invalid input` or `internal error`, never its own message.
- **Tokens and passwords are never stored in the clear.** Link, patient session and staff session
  tokens are random and stored only as SHA-256 hashes; staff passwords use scrypt. The request log
  hides a sign-in link's token (`logRedact.ts`).
- **Sign-in by text, with a step that asks.** With SMS keys the link goes only by text, to
  `PUBLIC_ORIGIN`. Opening it signs nobody in until the person presses Continue. The texted-link
  cap is counted in the database. What remains: the phone number is the only factor, so whoever
  has the phone or the text gets a session, and a session lasts until sign-out or 90 days without
  use. Without SMS keys, or with `SIGNIN_LINK_ON_SCREEN=true` (a demo switch, off by default), the
  link is shown on screen, so anyone who can type a phone number can sign in as that patient.
- **Clinic scoping and one role rule** (`clinic/access.ts`, tested), with every appointment join
  naming the clinic and migration 009 making a cross-clinic link impossible in the database. The
  role is read from the database on every request, so a demoted or removed account loses access
  at once.
- **The conversation's order is the server's.** The questions, the body picture, the offer of
  times and booking follow pure, tested state machines (`intake/stage.ts`, `intake/flow.ts`,
  `booking/decision.ts`). Each intake runs one turn at a time, across instances.
- **The emergency phrase list cannot be switched off by the model.** It runs on every turn next
  to the model's yes/no check; either one sends the patient to the 112 page.
- **Database TLS** (`packages/partners/src/postgres/tls.ts`, tested): a remote database always
  gets TLS; with `DATABASE_CA_CERT` the certificate and host name are checked. The live demo sets
  it: its start-up log reads `database TLS: remote database, verified (DATABASE_CA_CERT)`, and
  the same database addressed by its IP is refused (`ERR_TLS_CERT_ALTNAME_INVALID`). A fresh
  clone without the variable connects encrypted only, with a warning.

[#1]: https://github.com/zaidakhterr/tellmed-public-bbh/pull/1
[#3]: https://github.com/zaidakhterr/tellmed-public-bbh/pull/3
[#8]: https://github.com/zaidakhterr/tellmed-public-bbh/pull/8
[#11]: https://github.com/zaidakhterr/tellmed-public-bbh/pull/11
[#12]: https://github.com/zaidakhterr/tellmed-public-bbh/pull/12
[#13]: https://github.com/zaidakhterr/tellmed-public-bbh/pull/13
[#14]: https://github.com/zaidakhterr/tellmed-public-bbh/pull/14
[#15]: https://github.com/zaidakhterr/tellmed-public-bbh/pull/15
[#16]: https://github.com/zaidakhterr/tellmed-public-bbh/pull/16
[#17]: https://github.com/zaidakhterr/tellmed-public-bbh/pull/17
[#18]: https://github.com/zaidakhterr/tellmed-public-bbh/pull/18
[#19]: https://github.com/zaidakhterr/tellmed-public-bbh/pull/19
[#22]: https://github.com/zaidakhterr/tellmed-public-bbh/pull/22
[#24]: https://github.com/zaidakhterr/tellmed-public-bbh/pull/24
[#26]: https://github.com/zaidakhterr/tellmed-public-bbh/pull/26
