# Security

TellMed is a hackathon prototype with fictional data. This page says what protects it today and
what Aikido's AI code review found, with a verdict on each finding.

## What protects the app

- **Zen runtime firewall.** Aikido's Zen runs inside the Node server (`-r @aikidosec/firewall/instrument`
  in the start scripts). With `AIKIDO_BLOCK=true`, which the live demo sets, it blocks SQL injection,
  path traversal, SSRF and shell injection attempts as they happen. `/api/health` says whether it runs.
- **Response headers on every answer** (`apps/server/src/securityHeaders.ts`, tested): no MIME
  sniffing, no framing by another site (`X-Frame-Options: DENY`, `frame-ancestors 'none'`), the
  referrer cut to the origin, and HSTS for a year in production.
- **An enforced Content-Security-Policy** (`apps/server/src/csp.ts`, tested): scripts only from the
  app's own origin and the built page's inline scripts by SHA-256 hash; no eval, no frames, no
  objects, no other hosts except the speech service's WebSocket.
- **Tokens and passwords are never stored in the clear.** Patient link tokens, patient session
  tokens and staff session tokens are random and stored only as SHA-256 hashes; staff passwords use scrypt. Cookies are
  `HttpOnly`, `SameSite=Lax` and `Secure` in production. The request log hides the token of a
  sign-in link (`apps/server/src/logRedact.ts`).
- **The sign-in link goes by text.** With SMS keys, `POST /api/patient/start` never hands the
  link to the browser (`apps/server/src/patient/startAnswer.ts`, tested), and the texted link's
  address is the server's own (`PUBLIC_ORIGIN`), never a request header
  (`apps/server/src/patient/smsOrigin.ts`). Opening the link starts a session of its own, so the
  link's token is never the cookie (`apps/server/src/patient/sessionRules.ts`, tested). What
  remains: the phone number is the only factor; the texted link is a bearer token for 30 minutes
  (it may be opened more than once in that time, as a message app's preview opens it too), so
  whoever has the phone or the text then gets a session; and a session lasts until the patient
  signs out (on the call screen) or until 90 days pass without a use, so whoever holds the
  signed-in phone stays signed in.
  Two demo switches weaken this on purpose and are off by default: `SIGNIN_LINK_ON_SCREEN=true`
  shows the link on screen, so anyone who can type a phone number can sign in as that patient,
  and `DEMO_ACCOUNTS=true` signs in as any staff account of the demo clinic without a password.
  Without SMS keys (a fresh clone, the browser checks) the link is always shown.
- **Clinic scoping and one role rule.** Every clinic route filters by the signed-in staff member's
  clinic, taken from the session, never from the client. Who sees the clinical part of an
  appointment is one pure, tested function (`apps/server/src/clinic/access.ts`): a doctor's account
  only its own appointments, admin and reception their clinic's. The role is read from the database
  on every request, so a demoted or removed account loses access at once. A patient reaches only
  their own intakes.
- **An SMS cap** (`apps/server/src/patient/smsCap.ts`, tested): at most 3 texts to one number in
  10 minutes and 60 in an hour, per server process.
- **The conversation's order is the server's.** The questions, the body picture, the offer of
  times and booking follow pure, tested state machines (`intake/stage.ts`, `intake/flow.ts`,
  `booking/decision.ts`). Booking needs the stage `offered`, and a body-picture "Done" counts only
  when a mark is stored.
- **The emergency phrase list cannot be switched off by the model.** A bilingual phrase list
  (`intake/phrases.ts`) runs on every turn next to the model's yes/no check; either one sends the
  patient to the 112 page, so no model answer can stop the list from firing.

## Aikido's review

The review read an earlier copy of the repository; each verdict below was checked against `main`.
"Fixed here" means a unit test in this change proves it; "Fixed" with a PR number, an earlier change with its own test. Findings of one kind are grouped.

| Finding                                                                                                             | Verdict                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unvalidated Origin leaks passwordless patient tokens through SMS links                                              | **Fixed here.** The link's origin is `PUBLIC_ORIGIN`; without it production texts nothing (`smsOrigin.test.ts`).                                                                                                                                         |
| Reusable patient bearer tokens are written to request logs                                                          | **Fixed here.** The log shows `/api/patient/link/[token]` (`logRedact.test.ts`).                                                                                                                                                                         |
| Patient-controlled `marked` flag bypasses body-map completion                                                       | **Fixed here.** Done counts only when the intake has a pin or a line (`marks.test.ts`).                                                                                                                                                                  |
| Booking endpoint allows appointment creation before an intake is offered                                            | **Fixed here.** Slots, preference and booking answer 409 `not_offered` before the offer (`decision.test.ts`).                                                                                                                                            |
| Malformed `week` query can crash the clinic portal                                                                  | **Fixed here.** Anything not a real date shows this week (`week.test.ts`).                                                                                                                                                                               |
| Content Security Policy header not set                                                                              | **Fixed** in PRs #1 and #3 (`csp.test.ts`): an enforced CSP with hashed inline scripts; Aikido's rescan of the live site cleared it on 29 Nov 2026.                                                                                                      |
| HSTS header is missing                                                                                              | **Fixed** in PRs #1 and #3 (`securityHeaders.test.ts`): `max-age=31536000` in production; cleared by the rescan on 29 Nov 2026.                                                                                                                          |
| Missing anti-clickjacking header                                                                                    | **Fixed** in PRs #1 and #3 (`securityHeaders.test.ts`): `X-Frame-Options: DENY` and `frame-ancestors 'none'`; cleared by the rescan on 29 Nov 2026.                                                                                                      |
| CSP config allows inline CSS (Low, from the rescan)                                                                 | **Accepted for the prototype.** `style-src 'unsafe-inline'` is kept on purpose for the `<style>` element sonner injects; scripts stay limited to this origin and hashes, so inline styles cannot run code. A nonce or hash for that element is untested. |
| Admin operations are not revalidated after staff revocation                                                         | **Already handled.** The role is read per request; a role change or removal rechecks the actor under a lock (`not_admin`). Adding a member has a window of one request.                                                                                  |
| Clinic appointment detail can disclose a foreign clinic's intake through an unscoped intake link                    | **Not reachable.** Every appointment is written from one clinic-scoped intake and no route edits that link.                                                                                                                                              |
| Clinic staff can read body-map data for unbooked intakes                                                            | **By design.** Admin and reception see their own clinic's intakes; a doctor's account does not.                                                                                                                                                          |
| Cross-clinic staff email enumeration and global address reservation                                                 | **Accepted.** Emails are unique across clinics because sign-in is by email; only an admin can probe, and gets one neutral answer.                                                                                                                        |
| Generic API key detected in `memberRules.ts` (2)                                                                    | **Not a secret.** The password alphabet constant, not a key.                                                                                                                                                                                             |
| Unauthenticated patient-start endpoint issues a live patient login token                                            | **Fixed here.** With SMS keys the link goes only by text, never in the answer, also when the text fails (`startAnswer.test.ts`); shown only without keys or with the demo switch `SIGNIN_LINK_ON_SCREEN=true`.                                           |
| Login CSRF via the token-only magic-link GET                                                                        | **Accepted for the prototype.** A forged link signs the victim into the attacker's patient account, not the reverse; links last 30 minutes.                                                                                                              |
| Patient-start permits clinic-branded SMS; unbounded link rows; cap bypassed across processes                        | **Accepted for the prototype.** Fixed text, per-number and hourly cap, one server process; no per-IP rate limit yet.                                                                                                                                     |
| Repeated model-backed work; transcript growth without a cumulative limit                                            | **Accepted for the prototype.** Signed-in patients only, one turn at a time per intake; no per-IP rate limit yet.                                                                                                                                        |
| Gradium session capacity; unmetered browser credentials                                                             | **Accepted for the prototype.** Signed-in patients and staff only; the key allows two sessions (README, Known limits).                                                                                                                                   |
| `DEMO_ACCOUNTS` permits passwordless impersonation of the demo clinic                                               | **Accepted for the demo.** Off unless exactly `true`, and only for the clinic `demo`.                                                                                                                                                                    |
| Prompt injection can suppress emergency escalation                                                                  | **Partly handled.** The phrase list fires whatever the model says; the model's own check can be talked out of a yes.                                                                                                                                     |
| Patient text can prompt-inject the receptionist, triage and report models                                           | **Accepted for the prototype.** The server keeps the question order and fixed lines; the report is read next to the transcript.                                                                                                                          |
| Clinic name crosses the receptionist prompt boundary                                                                | **Accepted.** Only an admin of that clinic can set it.                                                                                                                                                                                                   |
| Context-blind emergency phrase matching can force an emergency                                                      | **Accepted on purpose.** A false 112 page is safer than a missed one.                                                                                                                                                                                    |
| Patient intake data is sent to Gemini (4 findings)                                                                  | **By design.** Gemini is the partner that runs the conversation and the report; the data is fictional.                                                                                                                                                   |
| Patient-derived clinical dialogue in server logs                                                                    | **Mostly not.** The per-turn line names the question key and `model` or `fixed`; a model client error can quote its request.                                                                                                                             |
| Microphone gate passes bystander speech; warm-up frames go to Gradium                                               | **Accepted, documented.** The gate's limits are in the README's Known limits.                                                                                                                                                                            |
| Clinic UI keeps patient data on screen after access is revoked                                                      | **Accepted.** What is on screen stays until the next poll, which gets 401 or 404.                                                                                                                                                                        |
| Database seeding logs live patient tokens; `db:list` prints every clinic                                            | **By design.** Developer tools on the developer's own terminal with database access, not the server.                                                                                                                                                     |
| Production Postgres connections do not verify the server; `DATABASE_URL` can turn TLS off                           | **Accepted for the prototype.** TLS 1.3 encrypts every connection; a verifying connection was tried and fails (`UNABLE_TO_VERIFY_LEAF_SIGNATURE`), so it needs the provider's CA first.                                                                  |
| CSRF can trigger report generation from the appointment GET                                                         | **Accepted.** Same-site cookies; the job is claimed once and only rewrites a missing report.                                                                                                                                                             |
| Report job races: lost after the response, stale workers, closed before a turn is saved                             | **Accepted for the prototype.** One process; the report is retried when an appointment is opened.                                                                                                                                                        |
| Concurrent emergency check can leave an appointment on an emergency intake                                          | **Accepted for the prototype.** A race of one turn; the booking insert rechecks the stage under a lock.                                                                                                                                                  |
| Overlapping turns after the 20 s wait; turns across instances                                                       | **Accepted for the prototype.** One server process (README, Known limits).                                                                                                                                                                               |
| Potential file inclusion via reading a file (22, in `verify.ts`, the browser drive helpers and the diagram scripts) | **Not applicable.** Developer tools reading paths from their own arguments; not part of the server.                                                                                                                                                      |
| Diagram scripts: symlinks, unvalidated version, output symlinks, size limit after read                              | **Not applicable.** Run only by the diagram's owner on their own files; not part of the server.                                                                                                                                                          |
| GitHub organization should enforce an IP allow list                                                                 | **Not applicable.** A personal account for a hackathon.                                                                                                                                                                                                  |
