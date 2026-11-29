// The body picture opens zoomed on the place the patient named: "neck" on the neck and
// shoulders (front), "rechtes Knie" on the right knee (front, viewer's left), "lower back" on
// the back view. Setup writes one completed intake per phrase for Sara, since the conversation
// that would write the facts needs Gemini; the open intake is left alone.
import type { DriveContext } from "../lib/browser.ts";

const cases = [
  { location: "neck", region: "neck-shoulders", view: "front", shot: "neck" },
  { location: "rechtes Knie", region: "knee-right", view: "front", shot: "right-knee" },
  { location: "lower back", region: "lower-back", view: "back", shot: "lower-back" },
];

export default async function bodyFocus(ctx: DriveContext) {
  const { page } = ctx;

  await ctx.step("Sara signs in", async () => {
    await ctx.signInPatient("Sara Yilmaz");
  });

  for (const each of cases) {
    await ctx.step(`"${each.location}" opens on ${each.region}`, async () => {
      const [row] = await ctx.query<{ id: string }>(
        `insert into intakes (clinic_id, patient_id, status, language, facts)
         select clinic_id, patient_id, 'completed', 'en', jsonb_build_object('location', $2::text)
         from intakes where id = $1 returning id`,
        ctx.run.openIntakeId,
        each.location,
      );

      if (!row) throw new Error("no intake row");

      const read = await ctx.api(`/api/pins/${row.id}`);

      ctx.record(`focus ${each.location}`, read.body.focus);
      ctx.expect(read.body.focus?.region === each.region, `focus is ${each.region}`);
      await ctx.go(`/dev/pins?intake=${row.id}`);

      const section = page.locator(`section[data-intake="${row.id}"][data-focus="${each.region}"]`);

      await section.waitFor({ timeout: 10_000 });
      await page.waitForTimeout(900);
      ctx.expect((await section.getAttribute("data-view")) === each.view, `view is ${each.view}`);
      ctx.expect(Number(await section.getAttribute("data-zoom")) > 1, "the picture is zoomed in");
      // The hint stays in the page and fades out, so read its state, not its visibility.
      ctx.expect(
        (await page.locator("[data-start-hint]").getAttribute("aria-hidden")) === "false",
        "the start hint shows over the picture",
      );
      await ctx.shot(each.shot);
    });
  }

  await ctx.step('"Whole body" zooms out', async () => {
    await page.getByRole("button", { name: "Whole body" }).click();
    await page.locator('section[data-zoom="1.00"]').waitFor({ timeout: 5_000 });
    await page.waitForTimeout(700);
    await ctx.shot("whole-body");
  });

  await ctx.step("the first touch on the picture takes the hint away", async () => {
    const box = await page.locator("[data-pins-box]").boundingBox();

    if (!box) throw new Error("the picture has no box");
    // A corner of the picture, away from the body and the buttons along the edges.
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.04);
    await page.locator('[data-start-hint][aria-hidden="true"]').waitFor({ timeout: 5_000 });
    await ctx.shot("hint-gone");
  });
}
