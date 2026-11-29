// The body atlas at /dev/atlas (and /?atlas): stacked layers, one figure at a time, part focus.
import type { DriveContext } from "../lib/browser.ts";

export default async function atlas(ctx: DriveContext) {
  const { page } = ctx;
  const stack = page.locator(".atlas-stack");

  await ctx.step("stacked layers render", async () => {
    await ctx.go("/dev/atlas");
    await page.getByRole("heading", { name: "Body atlas" }).waitFor();
    await stack.locator('[data-layer="skeleton"] svg').waitFor();

    const layers = await stack
      .locator("[data-layer]")
      .evaluateAll((nodes: Element[]) => nodes.map((node) => node.getAttribute("data-layer")));

    ctx.record("defaultLayers", layers);
    ctx.expect(
      layers.includes("outline") && layers.includes("skeleton"),
      "the outline and the skeleton are stacked",
    );
    await ctx.shot("stack-default");
  });

  await ctx.step("a layer chip toggles its layer", async () => {
    const chip = page.locator("button[aria-pressed]", { hasText: /^Muscles$/ }).first();
    const was = await chip.getAttribute("aria-pressed");

    await chip.click();
    await page.waitForFunction(
      (on: boolean) =>
        Boolean(document.querySelector('.atlas-stack [data-layer="muscles"] svg')) === on,
      was !== "true",
    );
    ctx.record("musclesToggled", { was, now: await chip.getAttribute("aria-pressed") });
    await ctx.shot("stack-muscles-toggled");
  });

  await ctx.step("picking a part zooms to it", async () => {
    await page
      .getByRole("button", { name: /^Right patella/ })
      .first()
      .click();
    await stack.locator(".lit").first().waitFor();

    const lit = await stack
      .locator(".lit")
      .evaluateAll((nodes: Element[]) => nodes.map((node) => node.getAttribute("data-part")));

    ctx.record("litParts", lit);
    ctx.expect(lit.includes("right-patella"), "the right patella is lit");
    ctx.expect(
      (await stack.getAttribute("style"))?.includes("scale(1)") === false,
      "the stack zoomed in",
    );
    await page.waitForTimeout(600);
    await ctx.shot("patella-focused");
  });

  await ctx.step("one figure at a time", async () => {
    await page.getByRole("button", { name: "One at a time" }).click();
    await page.locator("svg [data-part]").first().waitFor();
    await ctx.shot("single-skeleton");
  });

  await ctx.step("the old address still opens it", async () => {
    await ctx.go("/?atlas");
    await page.getByRole("heading", { name: "Body atlas" }).waitFor();
  });
}
