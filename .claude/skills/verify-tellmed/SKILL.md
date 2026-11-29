---

name: verify-tellmed
description: Launch, check and drive the real TellMed app (Vite + React patient and clinic portals over the Hono API, data in managed Postgres) in a throwaway instance with its own Postgres schema, using headless Chromium at phone size. Use after any change to TellMed, to prove a feature works in the browser with its database side effects, to reproduce a bug, or before opening a PR.
---

# Verify TellMed

TellMed is a phone-first web app: the patient portal (`/c/<clinic-slug>`), the clinic portal
(`/clinic`), and the dev body atlas (`/dev/atlas`). Its API (`/api/*`, Hono) is reached through
Vite's proxy on the same origin. A verification run gets its own Postgres schema `verify_<id>` in
the project's managed database, migrated and seeded with the fictional `demo` clinic, its own API
and web ports, and headless Chromium at 390×844. Everything goes through one helper:

```bash
node .claude/skills/verify-tellmed/verify.ts <command>
```

Run it from anywhere in the checkout. It needs Linux (it reads `/proc` and `ss`; untested on
macOS), the project's `.env` with `DATABASE_URL`, Node 24, and `pnpm install` done. On first use it installs `playwright-core@1.64.1` into
`~/.cache/verify-tellmed` (never into the repo) and uses Playwright's cached Chromium, or
`/usr/bin/google-chrome` if that is missing.

Unit tests, types and lint are separate: `pnpm check`, `pnpm typecheck`, `pnpm test`, `pnpm build`.

## Launch

The launcher is a supervisor that stays in the foreground until stopped. Start it as a
**background** command under `timeout` (never with `&`; an agent can't kill a process later), then
wait for it:

```bash
timeout -k 10 3600 node .claude/skills/verify-tellmed/verify.ts launch --minutes 55
node .claude/skills/verify-tellmed/verify.ts wait          # blocks until READY or FAILED (180 s)
```

Options: `--port <api>` and `--web-port <web>` (default: two free ports), `--minutes <n>` (stops
itself after that, default 60; keep it under the `timeout`).

What it does, in order, recording everything in `~/scratch/verify-tellmed/<run>/run.json`:

1. Picks the schema `verify_<time><hex>` and runs `apps/server/src/db/migrate.ts` and `seed.ts`
   with `DB_SCHEMA` set to it. It aborts unless migrate reports that exact schema, so a `.env`
   value can never redirect the run into `public` or a `t<N>` schema.
2. Runs the seed with `--links` and parses its output: one sign-in link path per patient (`run.links`) and the open
   intake's id (`run.openIntakeId`).
3. Starts the API (`node -r @aikidosec/firewall/instrument src/index.ts`, no `--watch`) and Vite
   (`apps/web/node_modules/vite/bin/vite.js --host 127.0.0.1`) as its own children, through
   `setpriv --pdeathsig TERM`, so they stop even when the launcher dies by SIGKILL.
   The API gets `DEMO_ACCOUNTS=true` (for every run, `share` included): a run holds only the
   fictional demo clinic, and the clinic-portal drive signs in through the Demo switcher.
4. Ready means usable: `/api/health` answers through the web port, the HTML is served, `ss` shows
   both ports held by the recorded child pids, a seeded patient link answers 302 to
   `/c/demo/sign-in#<token>` (a read-only proof of proxy, server and schema), and Chromium renders the home page's call
   button (`[data-testid="call"]`, `ready.png`). Then it prints
   `READY run=<id> web=http://127.0.0.1:<port> api=:<port> schema=verify_…`.

Several runs can live side by side (other worktrees, other agents): each has its own ports and
schema, and every command acts on the newest live run **started from this checkout** unless you
pass `--run <id>`. Never drive a run you did not start. `verify.ts list` shows all runs.

The web side hot-reloads; the API does not. After you edit `apps/server` or `packages/partners`,
the doctor fails "server code is what was launched": stop and launch again.

## Doctor

```bash
node .claude/skills/verify-tellmed/verify.ts doctor
```

Read-only. Prints PASS/FAIL and exits 1 on any FAIL: run is ready; the launcher pid is alive and
is ours; each port is held by our recorded child pid; the schema is a `verify_` one; `/api/health`
answers through the web proxy (lists partners on/off); the first seeded patient link answers 302
to `/c/demo/sign-in#<token>`; the links are under 24 h old; no server or partner source changed since launch;
same git commit as at launch. Run it first whenever anything looks odd. It never calls a partner
(no `pnpm smoke`: that makes live Gradium and F13 calls).

## Drive

```bash
node .claude/skills/verify-tellmed/verify.ts features          # list drives
node .claude/skills/verify-tellmed/verify.ts drive sign-in     # one feature
node .claude/skills/verify-tellmed/verify.ts drive sign-in --lang de   # German browser
node .claude/skills/verify-tellmed/verify.ts all               # every drive, PASS/FAIL table
```

A drive is `features/<feature>.drive.ts`, next to its map file `features/<feature>.md`. Drives are
found by listing the folder, so adding one edits no shared file. A drive default-exports
`async function (ctx: DriveContext)` (type in `lib/browser.ts`):

- `ctx.page`, `ctx.context`: Playwright page and context, 390×844, touch, `en-US` locale
  (`de-DE` with `--lang de`), fresh cookies per drive.
- `ctx.go(path)`: open a path on the run's web origin.
- `ctx.signInPatient(name = "Sara Yilmaz")`: opens the seeded link `/api/patient/link/<token>`
  in the browser like a texted link, presses Continue on the sign-in page it opens
  (`continueSignIn`, which every drive that signs in by a link uses), waits for `/c/demo`, checks
  `/api/patient/me`. Seeded
  patients: Lena Fischer and Tobias Wagner (completed intakes with reports, pins and upcoming
  appointments), Sara Yilmaz (the open intake `ctx.run.openIntakeId`).
- `ctx.signInStaff()`: `staff@demo.tellmed.example` / `tellmed-demo` (or `SEED_STAFF_PASSWORD`)
  through the portal's form at `/clinic` (`#clinic-email`, `#clinic-password`, the submit
  button), then checks `/api/clinic/me`. `ctx.signInStaff(email, wrongPassword, true)` expects the
  "wrong email or password" line instead. `ctx.signOutStaff()` clicks the portal's sign-out
  button and waits for the form.
- `ctx.api(path, method?, body?)`: a request with the page's cookies through the web origin;
  returns `{ status, body, headers }`, redirects not followed.
- `ctx.query(sql, ...params)`: read rows from the run's own schema (`$1` placeholders), to check
  side effects.
- `ctx.step(name, fn)`, `ctx.expect(ok, message)`, `ctx.shot(name)`, `ctx.record(name, value)`.

Selectors: route paths (`a[href^="/api/patient/link/"]`), ARIA roles and labels (`getByRole("group",
{ name: "Language" })`, `aria-pressed`, `lang`), and data attributes (`data-layer`, `data-part`).
Visible text is translated: match copy only when the drive fixes the language. When you build a
screen, give the drive a stable handle (an `aria-label`, a `data-testid`) rather than matching
classes or position. Uncaught page errors fail the drive.

Never open a live voice session (Gradium allows two per key, and one person testing by voice
uses both) and never call F13 from a drive; the atlas is static files. `features/README.md` lists
what no drive reaches for that reason.

## Evidence

Everything lands in `~/scratch/verify-tellmed/<run>/` and stays after cleanup:

- `run.json` (ports, pids, schema, seeded link paths, state), `migrate.log`, `seed.log`,
  `api.log`, `web.log`, `ready.png`, `drives.tsv` (one line per drive).
- Per drive, `NN-<feature>/`: numbered screenshots `NN-<name>.png`, `state.json` (API answers and
  rows read back), `steps.json` (each step, ok, ms), `console.json` (browser console and page
  errors), `result.json` (`ok`, `failure`), and `failure.png` on failure.

Proof standards: use the user's path (the link, the screen, the buttons), not internal setters or
test-only endpoints; capture the action and the resulting state; check the database side effect
with `ctx.query` next to what the screen shows. Partners without a production boundary are not
mocked: a drive that needs Gemini uses the real key, so keep such calls few. Read the screenshots
and `state.json`, not only the exit code.

`run.json` and `seed.log` hold sign-in tokens for the throwaway schema; they stop working when
cleanup drops it. Evidence is under `~/scratch`, never in the repo.

## Cleanup

```bash
node .claude/skills/verify-tellmed/verify.ts cleanup     # every run from this checkout
node .claude/skills/verify-tellmed/verify.ts stop        # only the newest live one
```

`stop` writes a stop file; the launcher stops its own two children and drops its schema, then
exits. `cleanup` does that for each run from this checkout, drops the schema of any run whose
launcher died without dropping it (SIGKILL from `timeout -k`; its children got SIGTERM from the
kernel), warns if a recorded pid still holds its
port, and lists any `verify_` schemas left in the database (it drops only schemas that a run of
this checkout recorded, never `public` or `t<N>`). The evidence folder stays. Run cleanup after
every attempt, including failed ones. Check afterwards: `ss -ltnp | grep <port>` is empty.

## Showing a run to a human

Never give anyone a `localhost` URL. On the Linux dev server, serve a run on the tailnet:

```bash
node .claude/skills/verify-tellmed/verify.ts share --web-port 5192 --hours 2
```

It runs the launcher under `zstack serve` (a user unit that outlives your shell), waits for READY
and prints `https://<this machine's tailnet name>:<port>`. Pick a port that `zstack serve list`
doesn't show. Stop it with `zstack unserve <port>`: the launcher gets SIGTERM, stops its children
and drops its schema. Sign-in links for that run are in its `seed.log`
(`https://…:<port>/api/patient/link/<token>`).

## Helpers

- `verify.ts`: every command above (`launch`, `wait`, `doctor`, `drive`, `all`, `stop`,
  `cleanup`, `share`, `list`, `features`). Executable; `node` runs the TypeScript directly.
- `lib/browser.ts`: the Playwright bootstrap and `DriveContext`.
- `lib/patient.ts`: the patient's steps for any drive: `startAsNewPatient(ctx)` (Call, a made-up
  phone number, the shown link, on into the intake; refuses to run when Vonage could text),
  `typeTurn(ctx, text)`, `converse(ctx, intakeId, options)` (answers each agent line by its topic
  until the times are offered), `pinKneeAndDone`, `closeSheetWithoutPin`, `topicOf` and
  `repeatedTopics` (which question a line asks, from its words), and the copy both languages use.
- `features/README.md`: the feature map; one `<feature>.md` and `<feature>.drive.ts` per feature.
- `pnpm db:list` with `DB_SCHEMA=<run schema>` lists that run's appointments.

## Adding a feature

1. Give the elements the drive needs stable handles (`aria-label`, `data-testid`, roles).
2. Write `features/<feature>.drive.ts` with the helpers above: drive the user path, take a
   `ctx.shot` per step, `ctx.record` the API answers, and `ctx.query` the rows the action wrote.
3. Write `features/<feature>.md` in the map's format (see `features/README.md`) and add one line
   for it to that README's index.
4. Launch, `drive <feature>`, read the evidence, cleanup.
