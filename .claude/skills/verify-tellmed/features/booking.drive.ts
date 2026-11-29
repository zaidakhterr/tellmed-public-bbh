// Booking: the slot card offers free slots for the open intake; picking one books it.
import type { DriveContext } from "../lib/browser.ts";

export default async function booking(ctx: DriveContext) {
  const { page } = ctx;
  const intakeId = ctx.run.openIntakeId;

  ctx.expect(Boolean(intakeId), "the seed printed an open intake id");

  const existing = await ctx.query<{ id: string }>(
    "select id from appointments where intake_id = $1",
    intakeId,
  );

  ctx.expect(
    existing.length === 0,
    "the open intake has no appointment yet (booking runs once per launch)",
  );

  await ctx.step("patient signs in with the link", async () => {
    await ctx.signInPatient("Sara Yilmaz");
  });

  const card = page.locator(`[data-intake="${intakeId}"]`);
  const slots = card.locator("[data-starts-at]:not([disabled])");

  await ctx.step("the slot card offers free slots", async () => {
    await ctx.go(`/dev/slots?intake=${intakeId}`);
    await slots.first().waitFor();

    const offered = await ctx.api(`/api/booking/slots?intake=${intakeId}`);

    ctx.record("offered", offered.body);
    ctx.record("slotButtons", await slots.count());
    await ctx.shot("slots");
  });

  await ctx.step("picking a slot books it", async () => {
    await slots.first().click();
    await page.locator(`[data-intake="${intakeId}"][data-booked]`).waitFor();
    await ctx.shot("booked");

    const rows = await ctx.query<{ doctor: string; startsAt: string; status: string }>(
      `select d.name as doctor, a.starts_at as "startsAt", a.status from appointments a
       join doctors d on d.id = a.doctor_id where a.intake_id = $1`,
      intakeId,
    );

    ctx.record("appointment", rows);
    ctx.expect(
      rows.length === 1 && rows[0]?.status === "booked",
      "one booked appointments row for the intake",
    );
  });
}
