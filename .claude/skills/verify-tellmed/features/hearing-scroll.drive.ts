// The words heard so far stay in view while they arrive, also in a long conversation: the faint
// bubble (`[data-hearing]`) never grows out of sight under the voice dock.
//
// No Gradium: a silent stand-in microphone, a made-up token, and a stand-in for the speech
// socket (`routeWebSocket`), which answers `ready` and then sends the words this drive picks.
// It sends no `step`, so the turn never ends and no model is called. The conversation is made
// long by adding turns to the answer of `GET /api/intake/:id` on its way to the page.

import type { DriveContext } from "../lib/browser.ts";

const said =
  "so it started about three days ago and it is mostly at the front of my head and it gets worse when I bend down or when I look at a bright screen for a long time and sometimes it also goes behind my eyes".split(
    " ",
  );

type Socket = {
  send: (message: string) => void;
  onMessage: (fn: (m: string | Buffer) => void) => void;
};

export default async function hearingScroll(ctx: DriveContext) {
  const { page } = ctx;
  const intakeId = ctx.run.openIntakeId;
  let speech: Socket | undefined;

  await ctx.context.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () =>
      new AudioContext().createMediaStreamDestination().stream;
  });
  await page.route("**/api/voice/token", (route) =>
    route.fulfill({ json: { token: "stand-in", voices: { en: "stand-in", de: "stand-in" } } }),
  );
  await page.routeWebSocket(/api\.gradium\.ai/, (socket: Socket) => {
    socket.onMessage((message) => {
      if (!String(message).includes('"setup"')) return;
      speech = socket;
      socket.send(
        JSON.stringify({
          type: "ready",
          request_id: "stand-in",
          sample_rate: 24000,
          frame_size: 1920,
        }),
      );
    });
  });
  await page.route(new RegExp(`/api/intake/${intakeId}(\\?|$)`), async (route) => {
    if (route.request().method() !== "GET") return route.continue();

    const response = await route.fetch();
    const body = await response.json();
    const first = body.turns[0];

    for (let n = 1; n <= 12; n += 1) {
      body.turns.push(
        { ...first, role: "patient", text: `Earlier answer number ${n}, a line or so long.` },
        { ...first, role: "agent", text: `Earlier question number ${n}, about as long as this?` },
      );
    }

    await route.fulfill({ response, json: body });
  });

  /** How far the heard bubble's lower edge is below the message window's (0 or less: in view). */
  const below = () =>
    page.evaluate(() => {
      const bubble = document.querySelector("[data-hearing]");
      const dock = document.querySelector('[data-testid="voice-dock"]');
      const box = document.querySelector('[data-testid="turns"]')?.parentElement;

      if (!bubble || !dock || !box) return null;

      const b = bubble.getBoundingClientRect();

      return {
        underWindow: Math.round(b.bottom - box.getBoundingClientRect().bottom),
        underDock: Math.round(b.bottom - dock.getBoundingClientRect().top),
        lines: Math.round(b.height),
      };
    });

  await ctx.step("a long conversation, voice on", async () => {
    await ctx.signInPatient();
    await ctx.go(`/c/demo/intake/${intakeId}`);
    await page.getByTestId("mic").click();
    await page.getByTestId("voice-dock").waitFor();
    for (let i = 0; i < 50 && !speech; i += 1) await page.waitForTimeout(100);
    ctx.expect(speech !== undefined, "the stand-in speech session opened");
    ctx.expect((await page.locator("[data-role]").count()) > 20, "the conversation is long");
    await ctx.shot("voice-on");
  });

  await ctx.step("each heard word stays above the dock", async () => {
    const readings = [];

    for (const [index, word] of said.entries()) {
      speech?.send(JSON.stringify({ type: "text", text: word, start_s: index * 0.3 }));
      await page.waitForTimeout(150);

      const reading = await below();

      readings.push({ word, ...reading });
      if (index === 3 || index === 20) await ctx.shot(`word-${index + 1}`);
    }

    ctx.record("readings", readings);
    await ctx.shot("all-words");

    const worst = Math.max(...readings.map((r) => r.underWindow ?? 999));

    ctx.record("worstUnderWindow", worst);
    ctx.expect(readings.at(-1)?.lines !== undefined, "the heard bubble is on screen");
    ctx.expect((readings.at(-1)?.lines ?? 0) > 60, "the heard bubble grew to several lines");
    ctx.expect(
      worst <= 0,
      `the heard bubble never ends below the message window (worst ${worst}px)`,
    );
  });
}
