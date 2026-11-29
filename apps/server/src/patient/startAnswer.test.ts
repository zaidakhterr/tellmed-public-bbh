import assert from "node:assert/strict";
import { test } from "node:test";
import { type StartAnswer, startAnswer } from "./startAnswer.ts";

const link = "/api/patient/link/c2lnbi1pbi10b2tlbg";

test("no link made, none shown", () => {
  assert.deepEqual(
    startAnswer({
      link: undefined,
      texted: false,
      smsConfigured: false,
      onScreenSwitch: undefined,
    }),
    { texted: false },
  );
});

test("the sign-in link reaches the browser only without SMS keys or with the demo switch", () => {
  const table: [
    smsConfigured: boolean,
    onScreen: string | undefined,
    texted: boolean,
    StartAnswer,
  ][] = [
    // No Vonage keys: the prototype path, the link is shown on screen.
    [false, undefined, false, { texted: false, link }],
    // Keys and the demo switch exactly `true`: texted and shown.
    [true, "true", true, { texted: true, link }],
    // Keys, switch off, text sent: the phone carries the link, the browser gets none.
    [true, undefined, true, { texted: true }],
    // Keys, switch off, text failed or held back by the cap: still no link.
    [true, undefined, false, { texted: false }],
  ];

  for (const [smsConfigured, onScreenSwitch, texted, answer] of table) {
    assert.deepEqual(
      startAnswer({ link, texted, smsConfigured, onScreenSwitch }),
      answer,
      `${smsConfigured} ${onScreenSwitch} ${texted}`,
    );
  }
});

test("only exactly `true` turns the switch on", () => {
  for (const onScreenSwitch of ["", "1", "TRUE", "yes", " true"]) {
    assert.deepEqual(startAnswer({ link, texted: false, smsConfigured: true, onScreenSwitch }), {
      texted: false,
    });
  }
});
