// How the app loads: the first screen's requests start with the page and are used once, a lazy
// screen never leaves an empty page behind it, and an early answer never outlives a sign-in.
import type { DriveContext } from "../lib/browser.ts";

/** In the page: note each frame's address and whether anything is on it. */
function watchFrames() {
  const frames: { path: string; empty: boolean; text: string }[] = [];

  Object.assign(window, { tellmedFrames: frames });

  const frame = () => {
    const root = document.getElementById("root");

    if (root) {
      const text = root.innerText.trim().replace(/\s+/g, " ").slice(0, 50);
      const seen = {
        path: location.pathname,
        // Words, or a picture standing in for them (the spinner, the call button).
        empty: text.length === 0 && !root.querySelector("main svg, main canvas, main input"),
        text,
      };
      const last = frames.at(-1);

      if (!last || last.path !== seen.path || last.empty !== seen.empty || last.text !== seen.text)
        frames.push(seen);
    }

    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}

export default async function loadFast(ctx: DriveContext) {
  const { page } = ctx;
  const asked: string[] = [];
  const first = ["/api/patient/clinic/demo", "/api/patient/me", "/api/patient/appointments"];

  page.on("request", (request: { url: () => string }) => {
    const { pathname } = new URL(request.url());

    if (pathname.startsWith("/api/")) asked.push(pathname);
  });
  // The signed-in call below starts voice by itself; no voice session is ever opened.
  await page.route("**/api/voice/token", (route: { abort: () => Promise<void> }) => route.abort());

  const leftEarly = () =>
    page.evaluate(() => {
      const early: Map<string, object> | undefined = Reflect.get(window, "tellmedEarly");

      return early ? [...early.keys()] : undefined;
    });

  await ctx.step("signed out: the three requests start with the page and are used", async () => {
    await ctx.go("/");
    await page.locator('[data-testid="call"]:not([disabled])').waitFor();

    const counts = first.map((path) => asked.filter((each) => each === path).length);

    ctx.record("signedOutRequests", { asked: [...asked], counts });
    // The dev server runs effects twice (StrictMode): once from the early answer, once anew.
    ctx.expect(
      counts.every((count) => count >= 1 && count <= 2),
      `each first request went out once (twice in StrictMode), got ${counts.join(", ")}`,
    );
    ctx.expect((await leftEarly())?.length === 0, "every early answer was handed to the client");
    await ctx.shot("call-signed-out");
  });

  await ctx.step("signed in: the early answers carry the name and the appointments", async () => {
    await ctx.signInPatient("Lena Fischer");
    await page.locator('[data-testid="call"]:not([disabled])').waitFor();
    await page.getByText("Lena Fischer").first().waitFor();

    const list = await ctx.api("/api/patient/appointments");
    const shown = await page.locator("main section li").count();

    ctx.record("appointments", { api: list.body?.appointments?.length, shown });
    ctx.expect(
      shown > 0 && shown === list.body?.appointments?.length,
      "the call screen lists the patient's appointments",
    );
    await ctx.shot("call-signed-in");
  });

  await ctx.step("Call into the intake: the call screen stays until the intake shows", async () => {
    await ctx.signInPatient("Sara Yilmaz");
    await page.locator('[data-testid="call"]:not([disabled])').waitFor();
    await page.evaluate(watchFrames);
    await page.locator('[data-testid="call"]').click();
    await page.waitForURL("**/intake/**");
    await page.locator('[data-testid="turns"] [data-role]').first().waitFor();

    const frames: { path: string; empty: boolean; text: string }[] = await page.evaluate(() =>
      Reflect.get(window, "tellmedFrames"),
    );

    ctx.record("framesIntoIntake", frames);
    ctx.expect(
      frames.every((frame) => !frame.empty),
      "no frame between the call screen and the intake is empty",
    );
    await ctx.shot("intake-after-call");
  });

  await ctx.step("clinic: an early 401 is not used after signing in", async () => {
    asked.length = 0;
    // The page starts /me and /doctors signed out (401); the form's sign-in follows at once.
    await ctx.signInStaff();
    await page.locator('[data-testid="week-title"]').waitFor();
    ctx.record("clinicRequests", [...asked]);
    ctx.expect(
      asked.filter((path) => path === "/api/clinic/doctors").length >= 2,
      "the doctors were asked for again after the sign-in",
    );
    ctx.expect((await leftEarly())?.length === 0, "no early answer is left after the sign-in");
    await ctx.shot("clinic-calendar");
  });
}
