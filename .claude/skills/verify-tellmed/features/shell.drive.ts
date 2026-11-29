// The page frame and the home page: the demo clinic's call screen, the language switcher, no way
// into the clinic portal except its address, 404.
import type { DriveContext } from "../lib/browser.ts";

export default async function shell(ctx: DriveContext) {
  const { page } = ctx;
  const language = page.getByRole("group", { name: "Language" });

  await ctx.step("home is the demo clinic's call screen", async () => {
    await ctx.go("/");
    await page.getByRole("button", { name: "Call TellMed", exact: true }).waitFor();
    await page.getByRole("heading", { level: 1 }).waitFor();
    ctx.record("heading", await page.getByRole("heading", { level: 1 }).textContent());
    await ctx.shot("home-en");
    ctx.expect(
      (await language.locator('button[lang="en"]').getAttribute("aria-pressed")) === "true",
      "an en-US browser starts in English",
    );
    ctx.expect(
      (await page.locator('a[href^="/clinic"]').count()) === 0,
      "nothing on the home page leads to the clinic portal",
    );
  });

  await ctx.step("switch to German, and it is remembered", async () => {
    await language.locator('button[lang="de"]').click();
    await page.getByRole("button", { name: "TellMed anrufen", exact: true }).waitFor();
    await page.reload();
    await page.getByRole("button", { name: "TellMed anrufen", exact: true }).waitFor();
    ctx.record("storedLanguage", await page.evaluate(() => Object.entries(localStorage)));
    await ctx.shot("home-de-after-reload");
    await language.locator('button[lang="en"]').click();
  });

  await ctx.step("/c/demo is the same call screen, and the logo returns home", async () => {
    await ctx.go("/c/demo");
    await page.getByRole("button", { name: "Call TellMed", exact: true }).waitFor();
    await ctx.shot("patient-entry");
    await page.getByLabel("TellMed home").click();
    await page.waitForURL((url: URL) => url.pathname === "/");
  });

  await ctx.step("Call without a sign-in asks for the phone number", async () => {
    await page.getByRole("button", { name: "Call TellMed", exact: true }).click();
    await page.locator("#phone").waitFor();
    await ctx.shot("home-phone");
  });

  await ctx.step("the clinic portal opens by its address", async () => {
    await ctx.go("/clinic");
    await page.getByRole("heading", { level: 1 }).waitFor();
    await ctx.shot("clinic");
  });

  await ctx.step("unknown path shows not found", async () => {
    await ctx.go("/no-such-page");
    await page.getByText("This page does not exist.").waitFor();
    await ctx.shot("not-found");
  });
}
