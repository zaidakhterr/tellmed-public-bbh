#!/usr/bin/env node
// verify-tellmed: launch, check and drive a throwaway TellMed instance.
// Usage: see SKILL.md next to this file. Run from anywhere inside the checkout.
import { type ChildProcess, execFileSync, spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  appendFileSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { browser, type DriveContext, makeContext } from "./lib/browser.ts";

const skillDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(skillDir, "../../..");
const featuresDir = join(skillDir, "features");
const evidenceRoot = process.env.VERIFY_TELLMED_DIR || join(homedir(), "scratch", "verify-tellmed");
const schemaPattern = /^verify_[a-z0-9]+$/;

export type Run = {
  id: string;
  checkout: string;
  dir: string;
  schema: string;
  apiPort: number;
  webPort: number;
  web: string;
  launcherPid: number;
  apiPid?: number;
  webPid?: number;
  gitHead: string;
  gitDirty: boolean;
  startedAt: string;
  readyAt?: string;
  stopsAt: string;
  state: "starting" | "ready" | "failed" | "stopping" | "stopped";
  failure?: string;
  links: Record<string, string>;
  openIntakeId?: string;
  schemaDropped?: boolean;
  stoppedAt?: string;
};

function say(line: string) {
  console.log(`[verify-tellmed] ${line}`);
}

function die(line: string): never {
  console.error(`[verify-tellmed] ${line}`);
  process.exit(1);
}

function sleep(ms: number) {
  return new Promise((done) => setTimeout(done, ms));
}

function flag(args: string[], name: string): string | undefined {
  const at = args.indexOf(`--${name}`);

  return at >= 0 ? args[at + 1] : undefined;
}

function loadEnv() {
  const file = join(root, ".env");

  if (existsSync(file)) process.loadEnvFile(file);
}

function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
}

export function save(run: Run) {
  writeFileSync(join(run.dir, "run.json"), `${JSON.stringify(run, null, 2)}\n`);
}

function read(dir: string): Run | undefined {
  const file = join(dir, "run.json");

  if (!existsSync(file)) return undefined;

  return JSON.parse(readFileSync(file, "utf8"));
}

function allRuns(): Run[] {
  if (!existsSync(evidenceRoot)) return [];

  const runs: Run[] = [];

  for (const name of readdirSync(evidenceRoot).sort()) {
    const run = read(join(evidenceRoot, name));

    if (run) runs.push(run);
  }

  return runs;
}

function alive(pid: number | undefined): boolean {
  if (!pid) return false;

  try {
    return readFileSync(`/proc/${pid}/cmdline`, "utf8").includes("verify.ts");
  } catch {
    return false;
  }
}

function pidAlive(pid: number | undefined): boolean {
  return Boolean(pid) && existsSync(`/proc/${pid}`);
}

/** The run to act on: --run <id>, else the newest live run started from this checkout. */
function currentRun(args: string[]): Run {
  const id = flag(args, "run");
  const runs = allRuns();

  if (id) {
    const found = runs.find((run) => run.id === id);

    return found ?? die(`no run ${id} under ${evidenceRoot}`);
  }

  const mine = runs.filter((run) => run.checkout === root && alive(run.launcherPid));
  const newest = mine.at(-1);

  return newest ?? die("no live run from this checkout: launch one first (see SKILL.md)");
}

function freePort(): Promise<number> {
  return new Promise((done, fail) => {
    const server = createServer();

    server.once("error", fail);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = address && typeof address === "object" ? address.port : 0;

      server.close(() => done(port));
    });
  });
}

/** pid of the process listening on 127.0.0.1:<port>, from `ss`. */
export function listener(port: number): number | undefined {
  const out = spawnSync("ss", ["-ltnpH", `sport = :${port}`], { encoding: "utf8" }).stdout ?? "";
  const match = out.match(/pid=(\d+)/);

  return match ? Number(match[1]) : undefined;
}

function serverEnv(run: Run): NodeJS.ProcessEnv {
  return {
    ...process.env,
    // A throwaway run serves only its own fictional demo clinic, so the clinic portal's demo
    // account switcher is on (the clinic-portal drive signs in through it).
    DEMO_ACCOUNTS: "true",
    DB_SCHEMA: run.schema,
    PORT: String(run.apiPort),
    WEB_PORT: String(run.webPort),
    HOST: "127.0.0.1",
  };
}

function oneShot(run: Run, script: string, args: string[] = []): string {
  const out = spawnSync(process.execPath, ["--env-file-if-exists=../../.env", script, ...args], {
    cwd: join(root, "apps/server"),
    env: serverEnv(run),
    encoding: "utf8",
  });

  const text = `${out.stdout}${out.stderr}`;

  if (out.status !== 0) throw new Error(`${script} failed:\n${text}`);

  return text;
}

async function dropSchema(run: Run): Promise<boolean> {
  if (!schemaPattern.test(run.schema)) throw new Error(`refusing to drop schema ${run.schema}`);

  process.env.DB_SCHEMA = run.schema;

  const { withSql } = await import("@tellmed/partners/postgres");

  // The pool stays open: the caller closes it once, after its last query.
  await withSql((sql) => sql`drop schema if exists ${sql(run.schema)} cascade`);

  return true;
}

async function waitFor(what: string, ms: number, check: () => Promise<boolean>) {
  const until = Date.now() + ms;

  while (Date.now() < until) {
    try {
      if (await check()) return;
    } catch {}
    await sleep(500);
  }

  throw new Error(`timed out waiting for ${what}`);
}

// ---------------------------------------------------------------- launch

/**
 * The command, run so that it gets SIGTERM if the launcher dies, even by SIGKILL (a hard
 * `timeout`). `setpriv` execs the command, so the child's pid is the server's own pid.
 */
function orphanProof(command: string[]): [string, string[]] {
  const [first = "", ...rest] = command;

  return existsSync("/usr/bin/setpriv")
    ? ["/usr/bin/setpriv", ["--pdeathsig", "TERM", "--", ...command]]
    : [first, rest];
}

async function launch(args: string[]) {
  loadEnv();

  if (!process.env.DATABASE_URL) die("no DATABASE_URL in .env: copy the project's .env first");

  const minutes = Number(flag(args, "minutes") || 60);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  const short = randomBytes(3).toString("hex");
  const id = `${stamp}-${short}`;
  const dir = join(evidenceRoot, id);

  mkdirSync(dir, { recursive: true });

  const apiPort = Number(flag(args, "port") || (await freePort()));
  const webPort = Number(flag(args, "web-port") || (await freePort()));

  const run: Run = {
    id,
    checkout: root,
    dir,
    schema: `verify_${stamp.slice(9)}${short}`,
    apiPort,
    webPort,
    web: `http://127.0.0.1:${webPort}`,
    launcherPid: process.pid,
    gitHead: git("rev-parse", "--short", "HEAD"),
    gitDirty: git("status", "--porcelain").length > 0,
    startedAt: new Date().toISOString(),
    stopsAt: new Date(Date.now() + minutes * 60_000).toISOString(),
    state: "starting",
    links: {},
  };

  save(run);
  say(`run ${id} in ${dir}`);

  const children: ChildProcess[] = [];
  let stopping = false;

  async function shutdown(reason: string) {
    if (stopping) return;
    stopping = true;
    run.state = run.state === "ready" || run.state === "starting" ? "stopping" : run.state;
    save(run);
    say(`stopping (${reason})`);

    for (const child of children) if (child.exitCode === null) child.kill("SIGTERM");

    await sleep(1500);

    for (const child of children) if (child.exitCode === null) child.kill("SIGKILL");

    try {
      run.schemaDropped = await dropSchema(run);
      say(`dropped schema ${run.schema}`);
    } catch (error) {
      run.schemaDropped = false;
      say(`could not drop schema ${run.schema}: ${String(error)}`);
    }

    if (run.state !== "failed") run.state = "stopped";
    run.stoppedAt = new Date().toISOString();
    save(run);
    await closePool();
    say(`stopped; evidence stays in ${dir}`);
    process.exit(run.failure ? 1 : 0);
  }

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));

  try {
    const migrated = oneShot(run, "src/db/migrate.ts");

    writeFileSync(join(dir, "migrate.log"), migrated);

    // The env must have won over the .env file, or we would be writing to another schema.
    if (!migrated.includes(`schema ${run.schema}:`)) {
      throw new Error(`migrate did not report schema ${run.schema}:\n${migrated}`);
    }

    // The seed prints its sign-in links only when asked.
    const seeded = oneShot(run, "src/db/seed.ts", ["--links"]);

    writeFileSync(join(dir, "seed.log"), seeded);

    for (const line of seeded.split("\n")) {
      const link = line.match(/^(.+): (\/api\/patient\/link\/\S+)$/);
      const open = line.match(/^open intake \((.+)\): (\S+)$/);

      if (link?.[1] && link[2]) run.links[link[1]] = link[2];

      if (open?.[2]) run.openIntakeId = open[2];
    }

    if (Object.keys(run.links).length === 0) throw new Error(`seed printed no links:\n${seeded}`);
    save(run);
    say(`schema ${run.schema} migrated and seeded`);

    const api = spawn(
      ...orphanProof([
        process.execPath,
        "--env-file-if-exists=../../.env",
        "-r",
        "@aikidosec/firewall/instrument",
        "src/index.ts",
      ]),
      { cwd: join(root, "apps/server"), env: serverEnv(run), stdio: ["ignore", "pipe", "pipe"] },
    );

    const web = spawn(
      ...orphanProof([
        process.execPath,
        join(root, "apps/web/node_modules/vite/bin/vite.js"),
        "--host",
        "127.0.0.1",
      ]),
      { cwd: join(root, "apps/web"), env: serverEnv(run), stdio: ["ignore", "pipe", "pipe"] },
    );

    for (const [child, name] of [
      [api, "api"],
      [web, "web"],
    ] as const) {
      const log = createWriteStream(join(dir, `${name}.log`));

      child.stdout?.pipe(log);
      child.stderr?.pipe(log);
      child.on("exit", (code) => {
        if (!stopping) {
          run.failure = `${name} exited with ${code}; see ${name}.log`;
          run.state = "failed";
          void shutdown(run.failure);
        }
      });
      children.push(child);
    }

    run.apiPid = api.pid;
    run.webPid = web.pid;
    save(run);

    await waitFor("/api/health through the web port", 60_000, async () => {
      const response = await fetch(`${run.web}/api/health`);

      return response.ok && Boolean((await response.json()).ok);
    });

    await waitFor("the web page", 30_000, async () =>
      (await (await fetch(`${run.web}/`)).text()).includes('id="root"'),
    );

    if (listener(run.apiPort) !== run.apiPid)
      throw new Error(`api port ${run.apiPort} is not ours`);

    if (listener(run.webPort) !== run.webPid)
      throw new Error(`web port ${run.webPort} is not ours`);

    const [name, path] = Object.entries(run.links)[0] ?? [];
    const redirect = await fetch(`${run.web}${path}`, { redirect: "manual" });

    // A GET of the link signs nobody in: it goes to the sign-in page, the token in the fragment.
    if (
      redirect.status !== 302 ||
      !redirect.headers.get("location")?.startsWith("/c/demo/sign-in#")
    ) {
      throw new Error(
        `${name}'s seeded link answered ${redirect.status}, not a redirect to /c/demo/sign-in`,
      );
    }

    // Ready means a browser renders the home page (the demo clinic's call button) from this instance.
    const chromium = await browser();
    const page = await (
      await chromium.newContext({ viewport: { width: 390, height: 844 } })
    ).newPage();

    await page.goto(`${run.web}/`);
    await page.getByTestId("call").waitFor({ timeout: 20_000 });
    await page.screenshot({ path: join(dir, "ready.png") });
    await chromium.close();

    run.state = "ready";
    run.readyAt = new Date().toISOString();
    save(run);
    say(`READY run=${id} web=${run.web} api=:${run.apiPort} schema=${run.schema}`);
  } catch (error) {
    run.state = "failed";
    run.failure = String(error instanceof Error ? error.message : error);
    save(run);
    say(`FAILED: ${run.failure}`);
    await shutdown("launch failed");

    return;
  }

  const stopFile = join(dir, "stop");

  while (true) {
    if (existsSync(stopFile)) return shutdown("stop requested");

    if (Date.now() > Date.parse(run.stopsAt)) return shutdown(`--minutes ${minutes} reached`);
    await sleep(500);
  }
}

// ---------------------------------------------------------------- wait

async function waitReady(args: string[]) {
  const ms = Number(flag(args, "seconds") || 180) * 1000;
  const began = Date.now();
  const since = began - 60_000;
  const until = began + ms;

  while (Date.now() < until) {
    // The run this wait is for: from this checkout, started in the last minute or still live,
    // and not one that had already ended before this wait began.
    const recent = allRuns().filter(
      (run) =>
        run.checkout === root &&
        (alive(run.launcherPid) || Date.parse(run.startedAt) > since) &&
        !(run.stoppedAt && Date.parse(run.stoppedAt) < began),
    );

    const newest = recent.at(-1);

    if (newest?.state === "ready" && alive(newest.launcherPid)) {
      say(`READY run=${newest.id} web=${newest.web} schema=${newest.schema}`);

      return;
    }

    if (newest && (newest.state === "failed" || newest.state === "stopped")) {
      die(`run ${newest.id} ${newest.state}: ${newest.failure ?? "see its logs"} (${newest.dir})`);
    }

    await sleep(1000);
  }

  die("no run became ready in time; read the newest run's *.log");
}

// ---------------------------------------------------------------- doctor

function newestSource(folder: string): number {
  let newest = 0;

  for (const entry of readdirSync(folder, { withFileTypes: true, recursive: true })) {
    if (
      !entry.isFile() ||
      !entry.name.endsWith(".ts") ||
      entry.parentPath.includes("node_modules")
    ) {
      continue;
    }

    newest = Math.max(newest, statSync(join(entry.parentPath, entry.name)).mtimeMs);
  }

  return newest;
}

async function doctor(args: string[]) {
  const run = currentRun(args);
  const results: { check: string; ok: boolean; detail: string }[] = [];

  function report(check: string, ok: boolean, detail: string) {
    results.push({ check, ok, detail });
    console.log(`${ok ? "PASS" : "FAIL"}  ${check}: ${detail}`);
  }

  report("run is ready", run.state === "ready", `${run.id} is ${run.state}`);
  report("launcher is ours and alive", alive(run.launcherPid), `pid ${run.launcherPid}`);

  const apiOwner = listener(run.apiPort);
  const webOwner = listener(run.webPort);

  report(
    "api port is ours",
    apiOwner === run.apiPid,
    `:${run.apiPort} held by pid ${apiOwner ?? "none"}, ours ${run.apiPid}`,
  );
  report(
    "web port is ours",
    webOwner === run.webPid,
    `:${run.webPort} held by pid ${webOwner ?? "none"}, ours ${run.webPid}`,
  );
  report("schema is a throwaway", schemaPattern.test(run.schema), run.schema);

  try {
    const health = await (await fetch(`${run.web}/api/health`)).json();
    const partners = Object.entries(health.partners ?? {}).map(
      ([name, on]) => `${name}=${on ? "on" : "off"}`,
    );

    report("health through the web proxy", health.ok === true, partners.join(" "));
  } catch (error) {
    report("health through the web proxy", false, String(error));
  }

  // A pure select: proves proxy, server and the run's schema in one request.
  const [name, path] = Object.entries(run.links)[0] ?? [];

  try {
    const response = await fetch(`${run.web}${path}`, { redirect: "manual" });

    report(
      "seeded patient link goes to the sign-in page",
      response.status === 302 &&
        response.headers.get("location")?.startsWith("/c/demo/sign-in#") === true,
      `${name}: ${response.status} -> ${response.headers.get("location")?.replace(/#.*/, "#<token>")}`,
    );
  } catch (error) {
    report("seeded patient link goes to the sign-in page", false, String(error));
  }

  const linkAge = (Date.now() - Date.parse(run.startedAt)) / 3_600_000;

  report(
    "patient links not expired",
    linkAge < 23.5,
    `${linkAge.toFixed(1)} h old (they last 24 h)`,
  );

  const serverEdited = newestSource(join(root, "apps/server/src")) > Date.parse(run.startedAt);
  const partnersEdited =
    newestSource(join(root, "packages/partners/src")) > Date.parse(run.startedAt);

  report(
    "server code is what was launched",
    !serverEdited && !partnersEdited,
    serverEdited || partnersEdited
      ? "server or partner sources changed after launch: stop and launch again (the web side hot-reloads)"
      : `launched at ${run.gitHead}${run.gitDirty ? " with local changes" : ""}`,
  );

  const head = git("rev-parse", "--short", "HEAD");

  report("same commit as launch", head === run.gitHead, `now ${head}, launched ${run.gitHead}`);

  if (results.some((result) => !result.ok)) process.exit(1);
}

// ---------------------------------------------------------------- drive

/** Drives share one pool (ctx.query); close it once, after the last drive. */
async function closePool() {
  const { closeSql } = await import("@tellmed/partners/postgres");

  await closeSql().catch(() => {});
}

function featureDrives(): string[] {
  if (!existsSync(featuresDir)) return [];

  const names: string[] = [];

  for (const file of readdirSync(featuresDir).sort()) {
    if (file.endsWith(".drive.ts")) names.push(file.slice(0, -".drive.ts".length));
  }

  return names;
}

async function driveOne(
  run: Run,
  feature: string,
  language: string,
): Promise<{ ok: boolean; dir: string; ms: number }> {
  const file = join(featuresDir, `${feature}.drive.ts`);

  if (!existsSync(file)) die(`no drive ${feature}; have: ${featureDrives().join(", ")}`);

  const { default: drive } = await import(pathToFileURL(file).href);
  const started = Date.now();
  const ctx: DriveContext = await makeContext(run, feature, language);

  say(`drive ${feature} -> ${ctx.dir}`);

  let ok = true;

  try {
    await drive(ctx);
  } catch (error) {
    ok = false;
    ctx.fail(error);
  }

  await ctx.finish(ok);

  const ms = Date.now() - started;
  const passed = ok && ctx.passed();

  appendFileSync(
    join(run.dir, "drives.tsv"),
    `${new Date().toISOString()}\t${feature}\t${passed ? "PASS" : "FAIL"}\t${ms}\t${ctx.dir}\n`,
  );

  return { ok: passed, dir: ctx.dir, ms };
}

async function drive(args: string[]) {
  const feature = args.find(
    (arg) =>
      !arg.startsWith("--") &&
      args[args.indexOf(arg) - 1] !== "--run" &&
      args[args.indexOf(arg) - 1] !== "--lang",
  );

  if (!feature) die(`which feature? have: ${featureDrives().join(", ")}`);

  const run = currentRun(args);

  loadEnv();
  process.env.DB_SCHEMA = run.schema;

  const result = await driveOne(run, feature, flag(args, "lang") || "en");

  say(`${result.ok ? "PASS" : "FAIL"} ${feature} in ${result.ms} ms; evidence ${result.dir}`);
  await closePool();
  process.exit(result.ok ? 0 : 1);
}

async function all(args: string[]) {
  const run = currentRun(args);

  loadEnv();
  process.env.DB_SCHEMA = run.schema;

  const rows: string[] = [];
  let failed = false;

  for (const feature of featureDrives()) {
    const result = await driveOne(run, feature, flag(args, "lang") || "en");

    failed ||= !result.ok;
    rows.push(
      `${result.ok ? "PASS" : "FAIL"}  ${feature.padEnd(16)} ${String(result.ms).padStart(6)} ms  ${result.dir}`,
    );
  }

  console.log(rows.join("\n"));
  await closePool();
  process.exit(failed ? 1 : 0);
}

// ---------------------------------------------------------------- stop and cleanup

async function stop(run: Run) {
  if (!alive(run.launcherPid)) return;

  writeFileSync(join(run.dir, "stop"), new Date().toISOString());
  say(`asked run ${run.id} to stop`);
  await waitFor(`run ${run.id} to stop`, 60_000, async () => !alive(run.launcherPid));
}

async function cleanup(args: string[]) {
  loadEnv();

  const id = flag(args, "run");
  const targets = allRuns().filter((run) => (id ? run.id === id : run.checkout === root));

  for (const run of targets) {
    if (alive(run.launcherPid)) await stop(run);

    const after = read(run.dir) ?? run;

    // A launcher killed hard (timeout -k) never dropped its schema: do it here.
    if (!after.schemaDropped) {
      try {
        after.schemaDropped = await dropSchema(after);
        after.state = after.state === "failed" ? "failed" : "stopped";
        save(after);
        say(`dropped schema ${after.schema} left by run ${after.id}`);
      } catch (error) {
        say(`could not drop ${after.schema}: ${String(error)}`);
      }
    }

    for (const [name, port, pid] of [
      ["api", after.apiPort, after.apiPid],
      ["web", after.webPort, after.webPid],
    ] as const) {
      if (pidAlive(pid) && listener(port) === pid)
        say(`WARNING: ${name} pid ${pid} still holds :${port}`);
    }
  }

  // Report (never drop) verify_ schemas still in the database; only a run's own record may drop one.
  try {
    const { withSql } = await import("@tellmed/partners/postgres");
    const left = await withSql(
      (sql) => sql<{ name: string }[]>`
        select schema_name as name from information_schema.schemata where schema_name like 'verify\_%'
      `,
    );

    const ours = new Set(targets.map((run) => run.schema));
    const names = left.map(
      (row) => `${row.name}${ours.has(row.name) ? " (this checkout's!)" : ""}`,
    );

    say(
      names.length > 0
        ? `verify_ schemas still in the database: ${names.join(", ")}`
        : "no verify_ schemas left in the database",
    );
  } catch (error) {
    say(`could not list schemas: ${String(error)}`);
  }

  await closePool();
  say(`cleaned ${targets.length} run(s); evidence stays in ${evidenceRoot}`);
}

// ---------------------------------------------------------------- share

function tailnetHost(): string {
  const status = JSON.parse(execFileSync("tailscale", ["status", "--json"], { encoding: "utf8" }));

  return String(status.Self?.DNSName ?? "").replace(/\.$/, "");
}

async function share(args: string[]) {
  const hours = Number(flag(args, "hours") || 2);
  const port = Number(flag(args, "web-port") || 5192);
  const self = fileURLToPath(import.meta.url);
  const out = spawnSync(
    "zstack",
    [
      "serve",
      String(port),
      "--hours",
      String(hours),
      "--dir",
      root,
      "--",
      process.execPath,
      self,
      "launch",
      "--web-port",
      String(port),
      "--minutes",
      String(Math.round(hours * 60)),
    ],
    { encoding: "utf8" },
  );

  if (out.status !== 0) die(`zstack serve failed: ${out.stderr || out.stdout}`);

  await waitFor(`the shared run on :${port}`, 180_000, async () =>
    allRuns().some(
      (run) => run.webPort === port && run.state === "ready" && alive(run.launcherPid),
    ),
  );

  say(
    `shared at https://${tailnetHost()}:${port} for ${hours} h; stop with: zstack unserve ${port}`,
  );
}

// ---------------------------------------------------------------- main

const [command = "help", ...rest] = process.argv.slice(2);

const commands: Record<string, (args: string[]) => Promise<void>> = {
  launch,
  wait: waitReady,
  doctor,
  drive,
  all,
  stop: async (args) => {
    await stop(currentRun(args));
  },
  cleanup,
  share,
  list: async () => {
    for (const run of allRuns()) {
      console.log(
        `${run.id}  ${run.state.padEnd(8)} ${alive(run.launcherPid) ? "live" : "dead"}  web :${run.webPort}  ${run.schema}  ${run.checkout}`,
      );
    }
  },
  features: async () => {
    console.log(featureDrives().join("\n"));
  },
};

const run = commands[command];

if (!run) {
  console.log(
    "usage: verify.ts launch|wait|doctor|drive <feature>|all|stop|cleanup|share|list|features",
  );
  process.exit(command === "help" ? 0 : 1);
}

await run(rest);
