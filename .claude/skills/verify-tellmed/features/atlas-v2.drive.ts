// The v2 body (BodyParts3D, drawn by F13) in the app: a tap on the right patella stores the
// dataset's id, a pinch zooms onto the knee, the clinic names what lies under each mark, and the
// credit shows under the picture.
import type { DriveContext } from "../lib/browser.ts";

/** A point 0 to 1 on the body frame, in page pixels, read from the picture's own stage SVG. */
async function onScreen(ctx: DriveContext, section: string, x: number, y: number) {
  return ctx.page.locator(`${section} svg[data-stage]`).evaluate(
    (svg, [fx, fy]) => {
      const [sx = 0, sy = 0, sw = 1, sh = 1] = (svg.getAttribute("viewBox") ?? "")
        .split(" ")
        .map(Number);
      const frame = { x: sx + 10, y: sy + 10, width: sw - 20, height: sh - 20 };
      const box = svg.getBoundingClientRect();
      const fit = Math.min(box.width / sw, box.height / sh);
      const left = box.left + (box.width - sw * fit) / 2;
      const top = box.top + (box.height - sh * fit) / 2;

      return {
        x: left + (frame.x + fx * frame.width - sx) * fit,
        y: top + (frame.y + fy * frame.height - sy) * fit,
      };
    },
    [x, y],
  );
}

/** Two fingers spread apart about a point, through the browser's own touch events. */
async function pinchOut(ctx: DriveContext, at: { x: number; y: number }, from: number, to: number) {
  const cdp = await ctx.context.newCDPSession(ctx.page);
  const fingers = (gap: number) => [
    { x: at.x - gap / 2, y: at.y, id: 1 },
    { x: at.x + gap / 2, y: at.y, id: 2 },
  ];

  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: fingers(from) });

  for (let step = 1; step <= 12; step += 1) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: fingers(from + ((to - from) * step) / 12),
    });
  }

  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

export default async function atlasV2(ctx: DriveContext) {
  const { page } = ctx;
  const intakeId = ctx.run.openIntakeId;
  const section = `section[data-intake="${intakeId}"]`;

  await ctx.step("the patient's picture shows the v2 skeleton and the credit", async () => {
    await ctx.signInPatient("Sara Yilmaz");

    // A tap on an earlier run's pin would remove it: take pins near the patella away first.
    const saved = await ctx.api(`/api/pins/${intakeId}`);
    const body = saved.body as {
      pins: { view: string; x: number; y: number }[];
      strokes: unknown[];
    };
    const kept = body.pins.filter(
      (pin) => pin.view !== "front" || Math.hypot(pin.x - 0.387, pin.y - 0.733) > 0.04,
    );

    if (kept.length !== body.pins.length) {
      await ctx.api(`/api/pins/${intakeId}`, "PUT", { pins: kept, strokes: body.strokes });
    }

    await ctx.go(`/dev/pins?intake=${intakeId}`);
    await page.locator(`${section}[data-pins-state="ready"]`).waitFor();
    await page
      .locator(`${section} [data-body-layer="skeleton"] [data-part="right-patella"]`)
      .waitFor();
    await page.waitForTimeout(800);

    const credit = await page.locator("[data-atlas-credit]").innerText();

    ctx.record("credit", credit);
    ctx.expect(credit.includes("BodyParts3D"), "the credit names BodyParts3D");
    ctx.expect(
      (await page.locator(`${section} [data-role="unchecked"]`).count()) === 0,
      "the dashed frames of unchecked tiles stay off the pin screen",
    );
    await ctx.shot("patient-whole-body");
  });

  await ctx.step("a pin on the right patella stores the dataset's id", async () => {
    // Front, Back, Skeleton, Muscles: the picture's controls are there (a tap is the only tool).
    await page.locator(`${section} button[aria-pressed]`).nth(3).waitFor();

    const before = Number((await page.locator(section).getAttribute("data-pin-count")) ?? "0");
    const patella = await onScreen(ctx, section, 0.387, 0.733);

    await page.touchscreen.tap(patella.x, patella.y);
    await page
      .locator(`${section}[data-pin-count="${before + 1}"][data-pins-state="saved"]`)
      .waitFor({ timeout: 10_000 });

    const rows = await ctx.query<{ part_id: string | null; layer: string; x: number; y: number }>(
      "select part_id, layer, x, y from intake_pins where intake_id = $1 order by created_at desc limit 1",
      intakeId,
    );

    ctx.record("pinRow", rows[0]);
    ctx.expect(rows[0]?.part_id === "right-patella", "the stored part is right-patella");
    ctx.expect(rows[0]?.layer === "skeleton", "on the skeleton layer");
    await ctx.shot("patient-pinned");
  });

  await ctx.step("a pinch zooms onto the knee", async () => {
    const knee = await onScreen(ctx, section, 0.387, 0.733);

    await pinchOut(ctx, knee, 30, 150);
    await page.waitForTimeout(700);

    const zoom = Number((await page.locator(section).getAttribute("data-zoom")) ?? "1");

    ctx.record("zoom", zoom);
    ctx.expect(zoom > 3, "zoomed in more than 3x");
    await ctx.shot("patient-knee-zoomed");
  });

  await ctx.step("the test pin is taken away again", async () => {
    // Other drives tap the same open intake and expect only their own pins.
    const saved = await ctx.api(`/api/pins/${intakeId}`);
    const body = saved.body as {
      pins: { view: string; x: number; y: number }[];
      strokes: unknown[];
    };
    const kept = body.pins.filter(
      (pin) => pin.view !== "front" || Math.hypot(pin.x - 0.387, pin.y - 0.733) > 0.04,
    );
    const put = await ctx.api(`/api/pins/${intakeId}`, "PUT", {
      pins: kept,
      strokes: body.strokes,
    });

    ctx.expect(put.status === 200, "the pins were saved without the test pin");
  });

  await ctx.step("the clinic names the structure under each mark", async () => {
    await ctx.signInStaff();

    const rows = await ctx.query<{ id: string }>(
      `select a.id from appointments a join patients p on p.id = a.patient_id
       where p.name = 'Lena Fischer' order by a.starts_at limit 1`,
    );
    const appointment = rows[0]?.id;

    ctx.expect(Boolean(appointment), "Lena Fischer has a seeded appointment");
    await ctx.go(`/clinic/appointments/${appointment}`);
    await page.locator('[data-under-marks="skeleton"]').waitFor({ timeout: 15_000 });
    await page.waitForTimeout(900);

    const names = await page
      .locator("[data-under-pin] [data-under-names]")
      .evaluateAll((nodes: Element[]) => nodes.map((node) => node.textContent));

    ctx.record("underPins", names);
    ctx.expect(
      names.some((name) => name?.includes("Right patella")),
      "a seeded knee pin is named as the right patella",
    );
    await page
      .locator('section[data-read-only="true"]')
      .evaluate((node) => node.scrollIntoView({ block: "start" }));
    await page.evaluate(() => window.scrollBy(0, -70));
    await page.waitForTimeout(300);
    await ctx.shot("clinic-appointment");
  });

  await ctx.step("/dev/atlas shows the v2 layers", async () => {
    await ctx.go("/dev/atlas");
    await page.locator('.atlas-stack [data-layer="skeleton"] svg').waitFor();
    await page.waitForTimeout(800);
    await ctx.shot("dev-atlas");
  });
}
