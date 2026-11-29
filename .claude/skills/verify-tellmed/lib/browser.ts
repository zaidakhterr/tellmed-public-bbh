// Headless Chromium for verify-tellmed, and the context every feature drive gets.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Run } from "../verify.ts";

/** Matches the Chromium build (1248) in the Playwright browser cache on the dev server. */
const playwrightVersion = "1.64.1";
const cacheDir = join(homedir(), ".cache", "verify-tellmed");
const phone = { width: 390, height: 844 };

// playwright-core is loaded at run time from the cache, without its types.
type Loose = any;

/** playwright-core from ~/.cache/verify-tellmed, installed there on first use (never into the repo). */
function playwright(): Loose {
  const entry = join(cacheDir, "node_modules", "playwright-core");

  if (!existsSync(entry)) {
    mkdirSync(cacheDir, { recursive: true });

    if (!existsSync(join(cacheDir, "package.json")))
      writeFileSync(join(cacheDir, "package.json"), '{"private":true}\n');
    console.log(
      `[verify-tellmed] installing playwright-core@${playwrightVersion} into ${cacheDir}`,
    );
    execFileSync(
      "npm",
      [
        "install",
        "--no-audit",
        "--no-fund",
        "--prefix",
        cacheDir,
        `playwright-core@${playwrightVersion}`,
      ],
      {
        stdio: "inherit",
      },
    );
  }

  return createRequire(join(cacheDir, "package.json"))("playwright-core");
}

/** A headless Chromium: Playwright's cached build if present, else the system Chrome. */
export async function browser(): Promise<Loose> {
  const { chromium } = playwright();
  const cached = chromium.executablePath();

  if (existsSync(cached)) return chromium.launch({ headless: true });

  for (const chrome of [
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ]) {
    if (existsSync(chrome)) return chromium.launch({ headless: true, executablePath: chrome });
  }

  throw new Error(
    `no Chromium: run npx playwright-core@${playwrightVersion} install chromium-headless-shell`,
  );
}

export type DriveContext = Awaited<ReturnType<typeof makeContext>>;

export async function makeContext(run: Run, feature: string, language: string) {
  const count = existsSync(run.dir)
    ? readdirSync(run.dir).filter((name) => /^\d\d-/.test(name)).length
    : 0;
  const dir = join(run.dir, `${String(count + 1).padStart(2, "0")}-${feature}`);

  mkdirSync(dir, { recursive: true });

  const chromium = await browser();
  const context = await chromium.newContext({
    viewport: phone,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: language === "de" ? "de-DE" : "en-US",
  });

  const page = await context.newPage();
  const state: Record<string, Loose> = {};
  const steps: { step: string; ok: boolean; ms: number; error?: string }[] = [];
  const consoleLines: { type: string; text: string; url?: string }[] = [];
  const pageErrors: string[] = [];
  let shots = 0;
  let failure: string | undefined;

  page.on("console", (message: Loose) =>
    consoleLines.push({ type: message.type(), text: message.text(), url: message.location()?.url }),
  );
  page.on("pageerror", (error: Error) => pageErrors.push(String(error.stack ?? error)));

  const ctx = {
    run,
    feature,
    language,
    dir,
    /** The instance's web origin; /api goes through Vite's proxy, like the app's own calls. */
    web: run.web,
    page,
    context,

    /** Screenshot numbered in order, e.g. 01-landing.png. */
    async shot(name: string) {
      shots += 1;
      const path = join(dir, `${String(shots).padStart(2, "0")}-${name}.png`);

      await page.screenshot({ path, fullPage: false });

      return path;
    },

    /** A value for state.json: API answers, rows read back, anything the end state is checked on. */
    record(name: string, value: Loose) {
      state[name] = value;
    },

    /** Run one named user step; its time and outcome go into steps.json. */
    async step<Result>(name: string, run: () => Promise<Result>): Promise<Result> {
      const started = Date.now();

      try {
        const result = await run();

        steps.push({ step: name, ok: true, ms: Date.now() - started });

        return result;
      } catch (error) {
        steps.push({ step: name, ok: false, ms: Date.now() - started, error: String(error) });
        throw error;
      }
    },

    /** Throw (and so fail the drive) unless `ok`. */
    expect(ok: boolean, message: string) {
      if (!ok) throw new Error(`expected: ${message}`);
    },

    /** Open a path on the web origin, e.g. ctx.go("/dev/atlas"). */
    async go(path: string) {
      await page.goto(`${run.web}${path}`);
    },

    /** A request from the page's own cookie jar, through the web origin. Returns { status, body }. */
    async api(path: string, method = "GET", body?: Loose) {
      const response = await context.request.fetch(`${run.web}${path}`, {
        method,
        data: body,
        maxRedirects: 0,
      });

      const text = await response.text();
      let parsed: Loose = text;

      try {
        parsed = JSON.parse(text);
      } catch {}

      return { status: response.status(), body: parsed, headers: response.headers() };
    },

    /**
     * Sign a seeded patient in the way the texted link does: open /api/patient/link/<token> in the
     * browser, which goes to the sign-in page (it signs nobody in), press Continue there, land on
     * /c/demo, then confirm with /api/patient/me. Names: Lena Fischer,
     * Tobias Wagner (completed intakes), Sara Yilmaz (the open intake; the default).
     */
    async signInPatient(name = "Sara Yilmaz") {
      const link = run.links[name];

      if (!link)
        throw new Error(`no seeded link for ${name}; have ${Object.keys(run.links).join(", ")}`);
      await page.goto(`${run.web}${link}`);
      await continueSignIn(page);
      await page.waitForURL("**/c/demo", { timeout: 15_000 });

      const me = await ctx.api("/api/patient/me");

      if (me.status !== 200 || me.body?.name !== name) {
        throw new Error(`/api/patient/me answered ${me.status} ${JSON.stringify(me.body)}`);
      }

      return me.body;
    },

    /**
     * Sign the demo staff member in through the clinic portal's form: open /clinic, fill
     * #clinic-email and #clinic-password, submit, wait for the form to go and /api/clinic/me to
     * answer 200. Returns the staff member. A wrong password leaves the form up: pass
     * `expectFailure` to get `undefined` back instead of an error.
     */
    async signInStaff(
      email = "staff@demo.tellmed.example",
      password = process.env.SEED_STAFF_PASSWORD || "tellmed-demo",
      expectFailure = false,
    ) {
      await page.goto(`${run.web}/clinic`);
      await page.locator("#clinic-email").fill(email);
      await page.locator("#clinic-password").fill(password);
      await page.locator('form button[type="submit"]').click();

      if (expectFailure) {
        await page
          .getByText(
            language === "de" ? "E-Mail oder Passwort falsch." : "Wrong email or password.",
          )
          .waitFor({ timeout: 10_000 });

        return undefined;
      }

      await page.locator("#clinic-email").waitFor({ state: "detached", timeout: 15_000 });

      const me = await ctx.api("/api/clinic/me");

      if (me.status !== 200) throw new Error(`/api/clinic/me answered ${me.status} after sign-in`);

      return me.body;
    },

    /**
     * The portal's sign-out button ("Sign out" / "Abmelden"); on a phone it is in the menu sheet,
     * which this opens first. Waits for the form to come back.
     */
    async signOutStaff() {
      const menu = page.getByRole("button", { name: language === "de" ? "Menü" : "Menu" });

      if (await menu.isVisible()) await menu.click();
      await page.getByRole("button", { name: language === "de" ? "Abmelden" : "Sign out" }).click();
      await page.locator("#clinic-email").waitFor({ timeout: 10_000 });
    },

    /** Read the run's own schema (DB_SCHEMA is set to it), for side effects the UI implies. */
    async query<Row>(text: string, ...values: Loose[]): Promise<Row[]> {
      const { withSql } = await import("@tellmed/partners/postgres");

      return withSql((sql) => sql.unsafe(text, values));
    },

    fail(error: Loose) {
      failure = String(error instanceof Error ? (error.stack ?? error.message) : error);
    },

    passed() {
      return !failure && pageErrors.length === 0;
    },

    async finish(ok: boolean) {
      if (!ok) await page.screenshot({ path: join(dir, "failure.png") }).catch(() => {});

      if (pageErrors.length > 0 && !failure) failure = `page errors: ${pageErrors.join("\n")}`;

      writeFileSync(join(dir, "state.json"), `${JSON.stringify(state, null, 2)}\n`);
      writeFileSync(join(dir, "steps.json"), `${JSON.stringify(steps, null, 2)}\n`);
      writeFileSync(
        join(dir, "console.json"),
        `${JSON.stringify({ console: consoleLines, pageErrors }, null, 2)}\n`,
      );
      writeFileSync(
        join(dir, "result.json"),
        `${JSON.stringify({ feature, run: run.id, schema: run.schema, ok: !failure, failure, url: page.url() }, null, 2)}\n`,
      );
      await chromium.close();
    },
  };

  return ctx;
}

/**
 * The sign-in page a texted link opens (`/c/<slug>/sign-in`): wait for its question and press
 * Continue. Every drive that signs in by a link goes through here.
 */
export async function continueSignIn(page: Loose) {
  await page.waitForURL("**/sign-in**", { timeout: 15_000 });
  await page.getByTestId("sign-in-continue").click({ timeout: 15_000 });
}
