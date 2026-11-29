// The microphone gate's switch on /dev/voice: on by default, remembered across a reload. No live
// voice session: the gate itself is unit-tested (apps/web/src/voice/gate.test.ts).
import type { DriveContext } from "../lib/browser.ts";
import { lang } from "../lib/patient.ts";

const label = {
  en: "Keep other voices out (near-field gate)",
  de: "Andere Stimmen fernhalten (Nahfeld-Schranke)",
};

export default async function voiceGate(ctx: DriveContext) {
  const { page } = ctx;
  const gate = page.getByLabel(label[lang(ctx)]);
  const stored = () => page.evaluate(() => localStorage.getItem("tellmed.voice.gate"));

  await ctx.step("the gate is on by default", async () => {
    await ctx.go("/dev/voice");
    await gate.waitFor();
    ctx.expect(await gate.isChecked(), "the switch starts on");
    ctx.expect(
      (await page.getByTestId("voice-gate").count()) === 0,
      "no meter before listening starts",
    );
    await ctx.shot("gate-on");
  });

  await ctx.step("switched off, it stays off after a reload", async () => {
    await gate.uncheck();
    ctx.record("storedOff", await stored());
    await page.reload();
    await gate.waitFor();
    ctx.expect(!(await gate.isChecked()), "the switch is still off");
    ctx.expect((await stored()) === "0", "remembered in this browser");
    await ctx.shot("gate-off-after-reload");
  });

  await ctx.step("switched on again", async () => {
    await gate.check();
    await page.reload();
    await gate.waitFor();
    ctx.expect(await gate.isChecked(), "the switch is on again");
  });
}
