// Body pins: tap the body picture to drop a pin, draw a circle with the pen, both are saved
// (intake_pins, intake_strokes) and come back after a reload; staff of the clinic see them
// read-only, zoomed on the marks with the region named, and cannot change them.
import type { DriveContext } from "../lib/browser.ts";

/** A point 0 to 1 on the body frame, in page pixels, read from the picture's own stage SVG. */
async function onScreen(ctx: DriveContext, intakeId: string, x: number, y: number) {
  return ctx.page.locator(`section[data-intake="${intakeId}"] svg[data-stage]`).evaluate(
    (svg, [fx, fy]) => {
      const [sx = 0, sy = 0, sw = 1, sh = 1] = (svg.getAttribute("viewBox") ?? "")
        .split(" ")
        .map(Number);
      // The stage is the body frame with 10 units round it (atlas/Body.tsx).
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

export default async function pins(ctx: DriveContext) {
  const { page } = ctx;
  const intakeId = ctx.run.openIntakeId;
  const section = page.locator(`section[data-intake="${intakeId}"]`);
  const pinsBox = section.locator("[data-pins-box]");

  ctx.expect(Boolean(intakeId), "the seed printed an open intake id");

  await ctx.step("Sara opens her intake's body picture", async () => {
    await ctx.signInPatient("Sara Yilmaz");
    await ctx.go(`/dev/pins?intake=${intakeId}`);
    await pinsBox.waitFor();
    await page.locator(`section[data-intake="${intakeId}"][data-pins-state="ready"]`).waitFor();
    await page.waitForTimeout(500);
    await ctx.shot("empty");
  });

  const before = Number((await section.getAttribute("data-pin-count")) ?? "0");

  await ctx.step("a tap drops a pin and saves it", async () => {
    const box = await pinsBox.boundingBox();

    if (!box) throw new Error("the body picture has no box");
    // A new spot per run: a tap on an earlier run's pin would remove it.
    await page.touchscreen.tap(
      box.x + box.width * 0.45,
      box.y + box.height * (0.62 + 0.04 * (before % 6)),
    );
    await page
      .locator(
        `section[data-intake="${intakeId}"][data-pin-count="${before + 1}"][data-pins-state="saved"]`,
      )
      .waitFor({ timeout: 10_000 });
    await ctx.shot("pinned");

    const rows = await ctx.query<{ view: string; part_id: string | null; layer: string }>(
      "select view, x, y, part_id, layer from intake_pins where intake_id = $1",
      intakeId,
    );

    ctx.record("rowsAfterTap", rows);
    ctx.expect(rows.length === before + 1, "one more intake_pins row");
  });

  const strokesBefore = Number((await section.getAttribute("data-stroke-count")) ?? "0");

  await ctx.step("the pen (the default tool) draws a circle round the right knee", async () => {
    ctx.expect((await section.getAttribute("data-tool")) === "draw", "the pen is the default");

    // The patient's right knee is on the viewer's left from the front.
    const points = [];

    for (let step = 0; step <= 24; step += 1) {
      const angle = (step / 24) * Math.PI * 2;

      points.push(
        await onScreen(ctx, intakeId, 0.4 + Math.cos(angle) * 0.07, 0.735 + Math.sin(angle) * 0.05),
      );
    }

    const [first, ...rest] = points;

    if (!first) throw new Error("no points");
    await page.mouse.move(first.x, first.y);
    await page.mouse.down();

    for (const point of rest) await page.mouse.move(point.x, point.y, { steps: 2 });

    await page.mouse.up();
    await page
      .locator(
        `section[data-intake="${intakeId}"][data-stroke-count="${strokesBefore + 1}"][data-pins-state="saved"]`,
      )
      .waitFor({ timeout: 10_000 });
    await ctx.shot("drawn");

    const rows = await ctx.query<{ view: string; points: [number, number][] }>(
      "select view, points from intake_strokes where intake_id = $1 order by created_at",
      intakeId,
    );
    const last = rows.at(-1);

    ctx.record(
      "strokeRows",
      rows.map((row) => ({ view: row.view, points: row.points.length })),
    );
    ctx.expect(rows.length === strokesBefore + 1, "one more intake_strokes row");
    ctx.expect(
      Boolean(last && last.view === "front" && last.points.length >= 4 && last.points.length <= 60),
      "the stroke is stored on the front, simplified to a few dozen points",
    );
    ctx.expect(
      (await section.getAttribute("data-pin-count")) === String(before + 1),
      "drawing dropped no pin",
    );
  });

  await ctx.step("the pin and the line are back after a reload", async () => {
    await page.reload();
    await page
      .locator(
        `section[data-intake="${intakeId}"][data-pin-count="${before + 1}"][data-stroke-count="${strokesBefore + 1}"]`,
      )
      .waitFor({ timeout: 10_000 });
    ctx.expect((await section.locator("path[data-stroke]").count()) >= 1, "the line is drawn");
    await ctx.shot("reloaded");
  });

  await ctx.step("staff read the pins; a change is refused", async () => {
    // Staff only: drop the patient's cookie first.
    await ctx.context.clearCookies();
    await ctx.signInStaff();

    const read = await ctx.api(`/api/pins/${intakeId}`);
    const write = await ctx.api(`/api/pins/${intakeId}`, "PUT", { pins: [] });

    ctx.record("staffRead", read.status);
    ctx.record("staffWrite", write.status);
    ctx.expect(read.status === 200, "staff read the pins (200)");
    ctx.expect(write.status === 403, "staff cannot change them (403)");
    await ctx.go(`/dev/pins?intake=${intakeId}&readOnly=1`);
    await page.locator("[data-pin]").first().waitFor({ timeout: 10_000 });
    await page.locator("path[data-stroke]").first().waitFor({ timeout: 10_000 });

    const region = await page.locator("[data-marked-region]").getAttribute("data-marked-region");

    await page.waitForTimeout(900);
    ctx.record("readOnlyRegion", region);
    ctx.record("readOnlyZoom", await section.getAttribute("data-zoom"));
    ctx.expect(Boolean(region), "the read-only view names the marked region");
    ctx.expect(Number(await section.getAttribute("data-zoom")) > 1, "it opens zoomed on the marks");
    await ctx.shot("read-only");
  });
}
