// Body pins: a tap on the body picture drops a pin that is saved (intake_pins) and comes back
// after a reload; there is no pen, no tool switch and no Undo, and a one-finger drag saves
// nothing. A line an intake already has (intake_strokes) still shows, to the patient and to
// staff, who see the marks read-only, zoomed, with the region named, and cannot change them.
// Clear empties the side, lines included.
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

/** One finger dragged across the picture, through the browser's own touch events. */
async function drag(
  ctx: DriveContext,
  from: { x: number; y: number },
  to: { x: number; y: number },
) {
  const cdp = await ctx.context.newCDPSession(ctx.page);
  const at = (share: number) => [
    { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share, id: 1 },
  ];

  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });

  for (let step = 1; step <= 16; step += 1) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(step / 16) });
  }

  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

/** A circle round the patient's right knee (on the viewer's left from the front), 0 to 1. */
function kneeCircle(): [number, number][] {
  const points: [number, number][] = [];

  for (let step = 0; step <= 24; step += 1) {
    const angle = (step / 24) * Math.PI * 2;

    points.push([
      Math.round((0.4 + Math.cos(angle) * 0.07) * 10000) / 10000,
      Math.round((0.735 + Math.sin(angle) * 0.05) * 10000) / 10000,
    ]);
  }

  return points;
}

export default async function pins(ctx: DriveContext) {
  const { page } = ctx;
  const intakeId = ctx.run.openIntakeId;
  const section = page.locator(`section[data-intake="${intakeId}"]`);
  const pinsBox = section.locator("[data-pins-box]");

  ctx.expect(Boolean(intakeId), "the seed printed an open intake id");

  await ctx.step("Sara opens her intake's body picture", async () => {
    // The booking drive may have closed this intake earlier in the same run, and a closed
    // intake's marks are read-only: this drive is about an open one.
    await ctx.query("update intakes set status = 'open' where id = $1", intakeId);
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

  await ctx.step("tapping is the only tool: no pen, no switch, no Undo; Clear stays", async () => {
    const gone = await section
      .getByRole("button", { name: /^(Draw|Zeichnen|Pin|Punkt|Undo|Rückgängig)$/ })
      .count();
    const clear = await section
      .getByRole("button", { name: /^(Clear this side|Diese Seite leeren)$/ })
      .count();
    const zoomIn = await section.getByRole("button", { name: /^(Zoom in|Vergrößern)$/ }).count();

    ctx.record("toolButtons", { gone, clear, zoomIn });
    ctx.expect(gone === 0, "no Draw, Pin or Undo button");
    ctx.expect(clear === 1 && zoomIn === 1, "Clear and the zoom buttons are there");
    ctx.expect((await section.getAttribute("data-tool")) === null, "no tool state on the picture");
  });

  const marks = async () => ({
    pins: Number((await section.getAttribute("data-pin-count")) ?? "-1"),
    strokes: Number((await section.getAttribute("data-stroke-count")) ?? "-1"),
    pinRows: (
      await ctx.query<{ n: number }>(
        "select count(*)::int as n from intake_pins where intake_id = $1",
        intakeId,
      )
    )[0]?.n,
    strokeRows: (
      await ctx.query<{ n: number }>(
        "select count(*)::int as n from intake_strokes where intake_id = $1",
        intakeId,
      )
    )[0]?.n,
  });
  const placed = () =>
    pinsBox
      .locator(":scope > div")
      .first()
      .evaluate((el: HTMLElement) => el.style.transform);

  await ctx.step("a one-finger drag across the picture stores no line and no pin", async () => {
    if (Number(await section.getAttribute("data-zoom")) > 1.01) {
      await section.getByRole("button", { name: /^(Whole body|Ganzer Körper)$/ }).click();
      await page.locator(`section[data-intake="${intakeId}"][data-zoom="1.00"]`).waitFor();
    }

    const box = await pinsBox.boundingBox();

    if (!box) throw new Error("the body picture has no box");

    const before = await marks();
    const scrolled = await page.evaluate(() => window.scrollY);

    await drag(
      ctx,
      { x: box.x + box.width * 0.25, y: box.y + box.height * 0.45 },
      { x: box.x + box.width * 0.75, y: box.y + box.height * 0.6 },
    );
    await page.waitForTimeout(1_200);

    const after = await marks();

    ctx.record("dragWhole", { before, after });
    ctx.expect(
      JSON.stringify(before) === JSON.stringify(after),
      "the drag at whole-body size changed no count and no row",
    );
    ctx.expect((await page.evaluate(() => window.scrollY)) === scrolled, "the page did not scroll");
  });

  await ctx.step("zoomed in, a one-finger drag pans the picture and stores nothing", async () => {
    await section.getByRole("button", { name: /^(Zoom in|Vergrößern)$/ }).click();
    await page.waitForTimeout(800);

    const box = await pinsBox.boundingBox();

    if (!box) throw new Error("the body picture has no box");

    const before = await marks();
    const from = await placed();

    await drag(
      ctx,
      { x: box.x + box.width * 0.3, y: box.y + box.height * 0.4 },
      { x: box.x + box.width * 0.7, y: box.y + box.height * 0.6 },
    );
    await page.waitForTimeout(1_200);

    const after = await marks();
    const to = await placed();

    ctx.record("dragZoomed", { before, after, from, to });
    ctx.expect(Number(await section.getAttribute("data-zoom")) > 1, "the picture is zoomed");
    ctx.expect(from !== to, "the drag moved the zoomed picture");
    ctx.expect(
      JSON.stringify(before) === JSON.stringify(after),
      "the zoomed drag changed no count and no row",
    );
    await ctx.shot("dragged");
  });

  await ctx.step("a line the intake already has is shown after a reload", async () => {
    // Nothing in the editor draws any more: an older line comes in through the API.
    const saved = await ctx.api(`/api/pins/${intakeId}`);
    const body = saved.body as { pins: unknown[]; strokes: unknown[] };
    const put = await ctx.api(`/api/pins/${intakeId}`, "PUT", {
      pins: body.pins,
      strokes: [...body.strokes, { view: "front", points: kneeCircle() }],
    });

    ctx.expect(put.status === 200, "the server still takes strokes (200)");
    await page.reload();
    await page
      .locator(
        `section[data-intake="${intakeId}"][data-pin-count="${before + 1}"][data-stroke-count="${body.strokes.length + 1}"]`,
      )
      .waitFor({ timeout: 10_000 });
    await page.locator(`section[data-intake="${intakeId}"] path[data-stroke]`).first().waitFor();
    await ctx.shot("reloaded");
  });

  await ctx.step("staff can't read an unbooked intake's pins", async () => {
    // Staff only: drop the patient's cookie first.
    await ctx.context.clearCookies();
    await ctx.signInStaff();

    // Staff reach an intake only through an appointment: unbooked, its marks are a 404. A fresh
    // intake of the same patient (earlier drives may have booked the seeded open one).
    const [fresh] = await ctx.query<{ id: string }>(
      `insert into intakes (clinic_id, patient_id, language) select clinic_id, patient_id, 'en'
         from intakes where id = $1 returning id::text`,
      intakeId,
    );
    const unbooked = await ctx.api(`/api/pins/${fresh?.id}`);

    await ctx.query("delete from intakes where id = $1", fresh?.id);

    ctx.record("staffReadUnbooked", unbooked.status);
    ctx.expect(
      unbooked.status === 404,
      `staff can't read an unbooked intake (got ${unbooked.status})`,
    );
  });

  await ctx.step("booked, staff read the pins; a change is refused", async () => {
    // Booked for the drive (removed again after the step), as a clinic screen would reach it.
    await ctx.query(
      `insert into appointments (clinic_id, intake_id, patient_id, doctor_id, starts_at, ends_at)
       select i.clinic_id, i.id, i.patient_id, d.id,
              date_trunc('day', now()) + interval '45 days 7 hours',
              date_trunc('day', now()) + interval '45 days 7 hours 20 minutes'
       from intakes i
       join lateral (select id from doctors where clinic_id = i.clinic_id order by name, id limit 1) d on true
       where i.id = $1`,
      intakeId,
    );

    try {
      const read = await ctx.api(`/api/pins/${intakeId}`);
      const write = await ctx.api(`/api/pins/${intakeId}`, "PUT", { pins: [] });

      ctx.record("staffRead", read.status);
      ctx.record("staffWrite", write.status);
      ctx.expect(read.status === 200, "staff read the pins (200)");
      ctx.expect(write.status === 403, "staff cannot change them (403)");
      await ctx.go(`/dev/pins?intake=${intakeId}&readOnly=1`);
      await page.locator("[data-pin]").first().waitFor({ timeout: 10_000 });
      await page.locator("path[data-stroke]").first().waitFor({ timeout: 10_000 });
      await page.locator("[data-under-line]").first().waitFor({ timeout: 10_000 });

      const region = await page.locator("[data-marked-region]").getAttribute("data-marked-region");

      await page.waitForTimeout(900);
      ctx.record("readOnlyRegion", region);
      ctx.record("readOnlyZoom", await section.getAttribute("data-zoom"));
      ctx.expect(Boolean(region), "the read-only view names the marked region");
      ctx.expect(
        Number(await section.getAttribute("data-zoom")) > 1,
        "it opens zoomed on the marks",
      );
      await ctx.shot("read-only");
    } finally {
      // Later drives book this intake themselves.
      await ctx.query(
        "delete from appointments where intake_id = $1 and starts_at > now() + interval '40 days'",
        intakeId,
      );
    }
  });

  await ctx.step("Clear empties the side, the old line with the pins", async () => {
    await ctx.context.clearCookies();
    await ctx.signInPatient("Sara Yilmaz");
    await ctx.go(`/dev/pins?intake=${intakeId}`);
    await page.locator(`section[data-intake="${intakeId}"][data-pins-state="ready"]`).waitFor();

    if ((await section.getAttribute("data-view")) !== "front") {
      await section.getByRole("button", { name: /^(Front|Vorne)/ }).click();
    }

    await section.getByRole("button", { name: /^(Clear this side|Diese Seite leeren)$/ }).click();
    await page
      .locator(`section[data-intake="${intakeId}"][data-pins-state="saved"]`)
      .waitFor({ timeout: 10_000 });

    const rows = await ctx.query<{ pins: number; strokes: number }>(
      `select (select count(*)::int from intake_pins where intake_id = $1 and view = 'front') as pins,
              (select count(*)::int from intake_strokes where intake_id = $1 and view = 'front') as strokes`,
      intakeId,
    );

    ctx.record("afterClear", rows[0]);
    ctx.expect(rows[0]?.pins === 0 && rows[0]?.strokes === 0, "no front pin or line is left");
    ctx.expect(
      (await section.locator("path[data-stroke]").count()) === 0,
      "no line is drawn on the front",
    );
    await ctx.shot("cleared");
  });
}
