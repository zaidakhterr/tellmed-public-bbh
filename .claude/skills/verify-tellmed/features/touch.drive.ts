// Touch and motion on the patient's screens: the body picture's sheet slides up from the bottom,
// a finger dragged across its picture marks nothing, it can be dragged shut by its handle, a press eases, large text cuts nothing off, and a toast
// follows the app's theme and font.
import type { DriveContext } from "../lib/browser.ts";
import { agentCount, copy, lang, replied, startAsNewPatient, typeTurn } from "../lib/patient.ts";

const says = {
  en: ["My right knee has hurt for three days.", "It stings when I climb stairs.", "About a six."],
  de: [
    "Mein rechtes Knie tut seit drei Tagen weh.",
    "Es sticht beim Treppensteigen.",
    "Etwa sechs.",
  ],
};

type Facts = { bodyMap: string | null };

export default async function touch(ctx: DriveContext) {
  const { page } = ctx;
  const language = lang(ctx);
  const t = copy[language];
  const sheet = page.locator('[data-slot="sheet-content"]');
  const handle = page.locator('[data-slot="sheet-handle"]');
  const top = () =>
    sheet.evaluate((el: Element) => Math.round(el.getBoundingClientRect().top)).catch(() => -1);

  const { intakeId } = await ctx.step("a new patient starts an intake", async () =>
    startAsNewPatient(ctx),
  );

  await ctx.step("the body picture is asked for and its sheet opens", async () => {
    await page.locator('[data-testid="turns"] [data-role="agent"]').first().waitFor({
      timeout: 20_000,
    });

    for (const line of says[language]) {
      if ((await sheet.count()) > 0) break;
      await typeTurn(ctx, line);
      await page.waitForTimeout(600);
    }

    await sheet.waitFor({ timeout: 10_000 });
    await handle.waitFor();
    await page.waitForTimeout(700);
    await ctx.shot("sheet-open");
  });

  await ctx.step(
    "a finger dragged across the picture marks nothing; tapping is the only tool",
    async () => {
      const pictureBox = sheet.locator("[data-pins-box]");
      const marks = sheet.locator("section[data-intake]");

      await page.locator('section[data-intake][data-pins-state="ready"]').waitFor();

      const box = await pictureBox.boundingBox();

      if (!box) throw new Error("the body picture has no box");

      const sheetTop = await top();
      const cdp = await ctx.context.newCDPSession(page);
      const finger = (share: number) => [
        { x: box.x + box.width * (0.25 + 0.5 * share), y: box.y + box.height * 0.5, id: 1 },
      ];

      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: finger(0) });

      for (let step = 1; step <= 16; step += 1) {
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: finger(step / 16),
        });
      }

      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await cdp.detach();
      await page.waitForTimeout(1_200);

      const [rows] = await ctx.query<{ pins: number; strokes: number }>(
        `select (select count(*)::int from intake_pins where intake_id = $1) as pins,
              (select count(*)::int from intake_strokes where intake_id = $1) as strokes`,
        intakeId,
      );
      const tools = await sheet
        .getByRole("button", { name: /^(Draw|Zeichnen|Pin|Punkt|Undo|Rückgängig)$/ })
        .count();

      ctx.record("pictureDrag", {
        rows,
        tools,
        pinCount: await marks.getAttribute("data-pin-count"),
        strokeCount: await marks.getAttribute("data-stroke-count"),
        sheetTop,
        after: await top(),
      });
      ctx.expect(rows?.pins === 0 && rows?.strokes === 0, "no pin and no line stored");
      ctx.expect(
        (await marks.getAttribute("data-pin-count")) === "0" &&
          (await marks.getAttribute("data-stroke-count")) === "0",
        "no pin and no line on the picture",
      );
      ctx.expect(tools === 0, "no Draw, Pin or Undo button");
      ctx.expect((await top()) === sheetTop, "the sheet stayed where it was");
    },
  );

  // The handle's middle, and the sheet's resting place.
  const grip = await handle.boundingBox();

  if (!grip) throw new Error("the sheet has no handle");

  const x = grip.x + grip.width / 2;
  const y = grip.y + 10;
  const rest = await top();

  await ctx.step("a short drag follows the finger and snaps back", async () => {
    await page.mouse.move(x, y);
    await page.mouse.down();

    for (let step = 1; step <= 6; step += 1) {
      await page.mouse.move(x, y + step * 10);
      await page.waitForTimeout(40);
    }

    const held = await top();

    await page.mouse.up();
    await page.waitForTimeout(700);

    const after = await top();

    ctx.record("shortDrag", { rest, held, after });
    ctx.expect(held === rest + 60, "the sheet moved 60 px with the finger");
    ctx.expect(after === rest, "let go, it is back where it was");
    ctx.expect((await sheet.count()) === 1, "and still open");
  });

  await ctx.step("a long drag closes it, like × without a mark", async () => {
    const before = await agentCount(ctx);

    await page.mouse.move(x, y);
    await page.mouse.down();

    for (let step = 1; step <= 10; step += 1) {
      await page.mouse.move(x, y + step * 30);
      await page.waitForTimeout(25);
    }

    const held = await top();

    await page.mouse.up();

    const next = await top();

    await sheet.waitFor({ state: "detached", timeout: 10_000 });
    await replied(ctx, before);

    const [row] = await ctx.query<Facts>(
      `select facts->>'body_map' as "bodyMap" from intakes where id = $1`,
      intakeId,
    );

    ctx.record("longDrag", { rest, held, next, facts: row });
    ctx.expect(held === rest + 300, "the sheet was 300 px down under the finger");
    ctx.expect(next >= held || next === -1, "it leaves from there, not back up first");
    ctx.expect(row?.bodyMap === "reasked", "the agent asks once more, as after ×");
    await ctx.shot("sheet-dragged-shut");
  });

  await ctx.step("opened again, the sheet slides up from the bottom edge", async () => {
    await page.getByRole("button", { name: t.bodyOpen }).click();
    await sheet.waitFor({ state: "attached" });

    const tops: number[] = [];

    for (let sample = 0; sample < 10; sample += 1) {
      tops.push(await top());
      await page.waitForTimeout(40);
    }

    await page.waitForTimeout(500);

    const settled = await top();

    const moves = await sheet.evaluate((el: Element) => {
      const style = getComputedStyle(el);

      return { property: style.transitionProperty, duration: style.transitionDuration };
    });

    ctx.record("slide", { tops, settled, moves });
    ctx.expect(moves.property.includes("translate"), "the sheet's transition names translate");
    ctx.expect(Math.max(...tops) - settled > 100, "it was seen on its way up");
    ctx.expect(settled === rest, "and settles where it rests");
  });

  await ctx.step("a button's press eases (scale is in its transition)", async () => {
    const property = await page
      .getByRole("button", { name: t.done })
      .evaluate((el: Element) => getComputedStyle(el).transitionProperty);

    ctx.record("press", property);
    ctx.expect(property.includes("scale"), "the button's transition names scale");
    await page.locator('[data-slot="sheet-close"]').click();
    await sheet.waitFor({ state: "detached", timeout: 10_000 });
    await page.waitForTimeout(1500);
  });

  await ctx.step("with text twice as large, Send is still on screen", async () => {
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    await page.waitForTimeout(400);

    const send = await page.getByRole("button", { name: t.submit }).boundingBox();
    const wider = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    const field = await page
      .getByRole("textbox", { name: t.answer })
      .evaluate((el: Element) => getComputedStyle(el).fontSize);

    ctx.record("largeText", { send, wider, field });
    ctx.expect(Boolean(send && send.y + send.height <= 844), "Send is inside the screen");
    ctx.expect(wider <= 0, "the page is no wider than the screen");
    ctx.expect(field === "32px", "the answer field's text grew too");
    await ctx.shot("large-text");
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "";
    });
  });

  await ctx.step("a toast follows the app's theme and font", async () => {
    // The system asks for dark; the app is light until its own `dark` class says otherwise.
    await page.emulateMedia({ colorScheme: "dark" });
    await page.route("**/api/intake/*/turn/stream", (route: { abort: () => Promise<void> }) =>
      route.abort(),
    );
    await page.getByRole("textbox", { name: t.answer }).fill("…");
    await page.getByRole("button", { name: t.submit }).click();

    const toast = page.locator("[data-sonner-toast]");

    await toast.first().waitFor({ timeout: 10_000 });

    const light = await page.locator("[data-sonner-toaster]").getAttribute("data-sonner-theme");
    const fonts = await toast.first().evaluate((el: Element) => ({
      toast: getComputedStyle(el).fontFamily,
      page: getComputedStyle(document.body).fontFamily,
    }));

    // A second failure updates the same toast instead of stacking another.
    await page.getByRole("button", { name: t.submit }).click();
    await page.waitForTimeout(600);

    const count = await toast.count();

    await ctx.shot("toast");
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await page.waitForTimeout(300);

    const dark = await page.locator("[data-sonner-toaster]").getAttribute("data-sonner-theme");

    await page.evaluate(() => document.documentElement.classList.remove("dark"));
    await page.unroute("**/api/intake/*/turn/stream");
    await page.emulateMedia({ colorScheme: null });
    ctx.record("toast", { light, dark, fonts, count });
    ctx.expect(light === "light", "light with the app, whatever the system says");
    ctx.expect(dark === "dark", "dark once the app is");
    ctx.expect(fonts.toast === fonts.page, "in the page's font");
    ctx.expect(count === 1, "one toast for the same failure");
  });
}
