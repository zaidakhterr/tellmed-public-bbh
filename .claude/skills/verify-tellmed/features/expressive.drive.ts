// The expressive patient screen without a live voice session: the agent's face and status line
// follow a typed turn (resting, thinking while the reply is held back, resting again), "Start
// talking" before the first answer, voice mode (the dock with the voice bars in place of the
// composer: waiting, thinking, speaking, held; End voice brings the composer back, and so does voice
// failing), the dark theme, and reduced motion.
//
// Voice mode without Gradium: a silent stand-in microphone (headless Chromium has none), and the
// voice token request is held, never answered, so no speech session opens (checked: no
// WebSocket). The engine reports `listening` before it asks for the token, and `speaking` before
// it asks for one to speak, so the dock's states show; `listening` with words needs a real voice.
import type { DriveContext } from "../lib/browser.ts";
import {
  agentCount,
  copy,
  lang,
  pinKneeAndDone,
  replied,
  startAsNewPatient,
} from "../lib/patient.ts";

const answer = {
  en: "My right knee has hurt for three days.",
  de: "Mein rechtes Knie tut seit drei Tagen weh.",
};

const secondAnswer = {
  en: "At the front, just below the kneecap.",
  de: "Vorne, direkt unter der Kniescheibe.",
};

const voiceCopy = {
  en: {
    endVoice: "End voice",
    micUnavailable: "Voice isn't available here; please type.",
  },
  de: {
    endVoice: "Sprache beenden",
    micUnavailable: "Sprache ist hier nicht verfügbar; bitte tippen Sie.",
  },
};

const presences = ["resting", "waiting", "listening", "thinking", "speaking", "held", "done"];

export default async function expressive(ctx: DriveContext) {
  const { page } = ctx;
  const language = lang(ctx);
  const t = copy[language];
  const v = voiceCopy[language];
  const presence = page.getByTestId("presence");
  const state = () => presence.getAttribute("data-presence");
  const dock = page.getByTestId("voice-dock");
  const textbox = page.getByRole("textbox", { name: t.answer });
  let intakeId = "";
  const voiceAttr = () => page.locator("main[data-voice]").getAttribute("data-voice");

  // A silent stand-in microphone for this drive's pages.
  await ctx.context.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () =>
      new AudioContext().createMediaStreamDestination().stream;
  });

  // Token requests are held, so no voice session opens; `release` fails them.
  const heldTokens: { abort: () => Promise<void> }[] = [];
  const sockets: string[] = [];

  // Vite's own hot-reload socket is on the page's origin; anything else would be speech.
  const own = ctx.web.replace(/^http/, "ws");

  page.on("websocket", (socket: { url: () => string }) => {
    if (!socket.url().startsWith(own)) sockets.push(socket.url());
  });
  await page.route("**/api/voice/token", (route: { abort: () => Promise<void> }) => {
    heldTokens.push(route);
  });

  async function release() {
    for (const route of heldTokens.splice(0)) await route.abort();
  }

  /** Exactly one presence, with its state and status line, in the dock or at the top. */
  async function presenceHolds(where: "dock" | "top") {
    ctx.expect((await presence.count()) === 1, `one presence on screen (${where})`);
    ctx.expect(presences.includes((await state()) ?? ""), "the presence names its state");
    ctx.expect(
      (await presence.getByRole("status").count()) === 1,
      "the presence carries its status line",
    );
    ctx.expect((await page.getByTestId("assistant-face").count()) === 1, "one face on screen");
    ctx.expect(
      (await presence.locator("canvas").count()) === (where === "dock" ? 1 : 0),
      where === "dock" ? "the bars' canvas is in the presence" : "no canvas while typing",
    );
    ctx.expect(
      (await presence.getByTestId("assistant-face").count()) === (where === "dock" ? 0 : 1),
      where === "dock" ? "the dock's face sits beside the presence" : "the face is in the presence",
    );
    ctx.expect(
      (await dock.getByTestId("presence").count()) === (where === "dock" ? 1 : 0),
      where === "dock" ? "the presence is in the dock" : "the presence heads the conversation",
    );
  }

  /** Voice mode: the dock and no composer. */
  async function inVoiceMode() {
    await dock.waitFor();
    ctx.expect((await textbox.count()) === 0, "no answer field in voice mode");
    ctx.expect(
      (await page.getByRole("button", { name: t.submit, exact: true }).count()) === 0,
      "no Send button in voice mode",
    );
    ctx.expect((await page.getByTestId("mic").count()) === 0, "no microphone button in voice mode");
    await presenceHolds("dock");
  }

  /** Typing mode: the composer and no dock. */
  async function inTypingMode() {
    await textbox.waitFor();
    ctx.expect((await dock.count()) === 0, "no dock in typing mode");
    await presenceHolds("top");
  }

  await ctx.step("a new intake rests, invites the first answer, and does not glow", async () => {
    intakeId = (await startAsNewPatient(ctx)).intakeId;
    await presence.waitFor();
    ctx.expect((await state()) === "resting", "the face rests before anything is said");
    ctx.expect((await voiceAttr()) === "off", "no voice while voice is off");
    ctx.expect(
      (await page.getByTestId("start-talking").count()) === 1,
      "a large Start talking button under the greeting",
    );
    ctx.expect(
      (await presence.getByTestId("assistant-face").count()) === 1,
      "the assistant's face heads the conversation",
    );
    await inTypingMode();
  });

  await ctx.step(
    "voice mode puts the dock in place of the composer; End voice ends it",
    async () => {
      await page.getByTestId("mic").click();
      await inVoiceMode();
      ctx.expect((await state()) === "waiting", "the dock waits for the patient");
      ctx.expect((await voiceAttr()) === "quiet", "the microphone is open, no voice heard");
      await ctx.shot("dock-waiting");
      await page.getByRole("button", { name: v.endVoice, exact: true }).click();
      await inTypingMode();
      ctx.expect((await state()) === "resting", "the face rests at the top again");
      ctx.expect((await voiceAttr()) === "off", "voice is off");
      await release();
      await ctx.shot("dock-ended");
    },
  );

  await ctx.step("a typed turn shows the thinking state until the reply arrives", async () => {
    // Hold the reply back 2.5 s so the state can be seen and photographed.
    await page.route("**/api/intake/*/turn/stream", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      await route.continue();
    });

    const before = await agentCount(ctx);

    await page.getByRole("textbox", { name: t.answer }).fill(answer[language]);
    await page.getByRole("button", { name: t.submit, exact: true }).click();
    await page.locator('[data-testid="presence"][data-presence="thinking"]').waitFor();
    ctx.expect(
      (await page.getByRole("img", { name: /…/ }).count()) === 1,
      "a typing bubble where the reply will appear",
    );
    await ctx.shot("thinking");
    ctx.record("reply", await replied(ctx, before));
    await page.unroute("**/api/intake/*/turn/stream");
    await page.locator('[data-testid="presence"][data-presence="resting"]').waitFor();
    ctx.expect(
      (await page.getByTestId("start-talking").count()) === 0,
      "Start talking is gone once the patient has answered",
    );
    await ctx.shot("reply");
  });
  await ctx.step("the dock shows thinking, held, then speaking", async () => {
    const sheet = page.locator(`section[data-intake="${intakeId}"]`);

    // The first reply may have asked for the body picture already: mark it, still typing.
    if ((await sheet.count()) === 1) ctx.record("firstPin", await pinKneeAndDone(ctx, intakeId));

    // A typed answer is on its way when voice comes on: the dock thinks.
    await page.route("**/api/intake/*/turn/stream", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      await route.continue();
    });

    const before = await agentCount(ctx);

    await textbox.fill(secondAnswer[language]);
    await page.getByRole("button", { name: t.submit, exact: true }).click();
    await page.getByTestId("mic").click();
    await inVoiceMode();
    await page.locator('[data-testid="presence"][data-presence="thinking"]').waitFor();
    await ctx.shot("dock-thinking");
    await replied(ctx, before);
    await page.unroute("**/api/intake/*/turn/stream");
    await page.waitForTimeout(500);

    // The body picture is asked for by the second answer at the latest. Asked now, the agent
    // opens it; asked before, "Show on body" above the dock does. Either way, with voice on,
    // the microphone pauses (after the 2 s take-back window when the agent opened it).
    const askedNow = (await sheet.count()) === 1;

    ctx.record("bodyAskedBySecondAnswer", askedNow);

    if (!askedNow) {
      await page.locator('[data-testid="presence"][data-presence="speaking"]').waitFor();
      await ctx.shot("dock-speaking");
      await page.getByRole("button", { name: t.bodyOpen, exact: true }).click();
    }

    await page.locator('[data-testid="presence"][data-presence="held"]').waitFor({ timeout: 8000 });
    ctx.expect(
      (await page.getByTestId("mic-paused").count()) === 1,
      "the sheet says the microphone is paused",
    );
    ctx.expect((await dock.count()) === 1, "the dock stays under the sheet");
    await ctx.shot("dock-held");

    if (askedNow) {
      // Done with a pin: the next reply is said (its token held, so it stays speaking).
      ctx.record("afterPin", await pinKneeAndDone(ctx, intakeId));
      await page.locator('[data-testid="presence"][data-presence="speaking"]').waitFor();
      await ctx.shot("dock-speaking");
    } else {
      await page.getByRole("button", { name: t.done, exact: true }).click();
      await sheet.waitFor({ state: "detached" });
    }

    await inVoiceMode();
  });

  await ctx.step("voice failing brings the composer back at once", async () => {
    await release();
    await inTypingMode();
    ctx.expect(
      (await page.getByTestId("mic").getAttribute("aria-label")) === v.micUnavailable,
      "the microphone button says voice isn't available",
    );
    ctx.expect(await page.getByTestId("mic").isDisabled(), "the microphone button is disabled");
    ctx.record("sockets", sockets);
    ctx.expect(sockets.length === 0, "no voice session was opened");
    await ctx.shot("voice-failed");
  });

  await ctx.step("the dark theme keeps the face and the composer", async () => {
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await page.waitForTimeout(300);
    await ctx.shot("dark");
    await page.evaluate(() => document.documentElement.classList.remove("dark"));
  });

  await ctx.step("under reduced motion replies fade without moving", async () => {
    // The reply may have opened the body picture sheet, so read the bubble already on screen:
    // its animation follows the media query.
    await page.emulateMedia({ reducedMotion: "reduce" });

    const animation = await page
      .locator('[data-testid="turns"] [data-role="agent"]')
      .last()
      .evaluate((bubble) => getComputedStyle(bubble).animationName);

    ctx.record("reducedAnimation", animation);
    ctx.expect(animation === "fade-in", "a reply only fades in");
  });

  await ctx.step("the call screen's ring stops under reduced motion", async () => {
    await ctx.go("/c/demo");
    await page.getByTestId("call").waitFor();

    const ring = await page.getByTestId("call").evaluate((button) => {
      const sibling = button.previousElementSibling;

      return sibling ? getComputedStyle(sibling).animationName : "missing";
    });

    ctx.record("ringAnimation", ring);
    ctx.expect(ring === "none", "no ring animation under reduced motion");
    await ctx.shot("call-reduced-motion");
  });
}
