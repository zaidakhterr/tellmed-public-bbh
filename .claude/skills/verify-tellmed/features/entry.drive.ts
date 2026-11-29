// Patient entry: Call on /c/demo asks for a phone number, the sign-in link is shown on screen (no
// SMS), the link signs the patient in and goes on into a new intake with the greeting and "Start
// talking"; Call again (signed in) opens the same intake.
import type { DriveContext } from "../lib/browser.ts";
import { copy, lang, startAsNewPatient } from "../lib/patient.ts";

export default async function entry(ctx: DriveContext) {
  const { page } = ctx;
  const t = copy[lang(ctx)];

  await ctx.step("a wrong number is refused on the screen", async () => {
    await ctx.go("/c/demo");
    await page.getByRole("button", { name: t.call, exact: true }).click();
    await page.locator("#phone").fill("0151 123");
    await page.getByRole("button", { name: t.send }).click();
    await page.locator('#phone[aria-invalid="true"]').waitFor();
    await ctx.shot("phone-invalid");
  });

  const { phone, intakeId } = await ctx.step(
    "Call, number, shown link, on into the intake",
    async () => startAsNewPatient(ctx),
  );

  await ctx.step("the intake opens with the greeting", async () => {
    await page
      .locator('[data-testid="turns"] [data-role="agent"]')
      .first()
      .waitFor({ timeout: 20_000 });
    await ctx.shot("intake-greeting");
  });

  await ctx.step("the signed-in patient gets a voice token (no session is opened)", async () => {
    const token = await ctx.api("/api/voice/token", "POST");

    ctx.record("voiceTokenStatus", token.status);
    ctx.expect(token.status === 200, "POST /api/voice/token answers 200 for a signed-in patient");
  });

  await ctx.step("rows: patient for the clinic and phone, one open intake", async () => {
    const me = await ctx.api("/api/patient/me");
    const rows = await ctx.query<{ phone: string; slug: string; status: string; language: string }>(
      `select p.phone, c.slug, i.status, i.language from intakes i
       join patients p on p.id = i.patient_id join clinics c on c.id = p.clinic_id where i.id = $1`,
      intakeId,
    );

    ctx.record("me", me.body);
    ctx.record("rows", rows);
    ctx.expect(me.status === 200, "/api/patient/me answers 200");
    ctx.expect(
      rows.length === 1 && rows[0]?.phone === phone && rows[0]?.slug === "demo",
      "the intake belongs to a demo patient with this phone",
    );
    ctx.expect(rows[0]?.status === "open", "the intake is open");
  });

  await ctx.step("signed in, Call returns the same open intake", async () => {
    await ctx.go("/c/demo");
    await ctx.shot("entry-signed-in");
    // The drive's browser has no microphone: voice fails to start, so no Gradium session opens
    // and the conversation stays typed.
    await page.getByRole("button", { name: t.call, exact: true }).click();
    await page.waitForURL(`**/c/demo/intake/${intakeId}`, { timeout: 15_000 });
    await page.locator('[data-testid="turns"] [data-role="agent"]').first().waitFor();
  });
}
