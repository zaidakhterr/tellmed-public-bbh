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
      production: false,
    }),
    { texted: false },
  );
});

test("the sign-in link reaches the browser only outside production: with the demo switch, or without SMS keys", () => {
  const table: [
    production: boolean,
    smsConfigured: boolean,
    onScreen: string | undefined,
    texted: boolean,
    StartAnswer,
  ][] = [
    // Development, no Vonage keys: a fresh clone and the drives, the link is shown on screen.
    [false, false, undefined, false, { texted: false, link }],
    // Production, no Vonage keys, switch off: no link, so no sign-in by a typed number.
    [true, false, undefined, false, { texted: false }],
    [true, false, "1", false, { texted: false }],
    // Production, the demo switch exactly `true`: it does not count there, with keys or without.
    [true, false, "true", false, { texted: false }],
    [true, true, "true", true, { texted: true }],
    // Development, keys and the demo switch exactly `true`: texted and shown.
    [false, true, "true", true, { texted: true, link }],
    // Keys, switch off, text sent: the phone carries the link, the browser gets none.
    [false, true, undefined, true, { texted: true }],
    [true, true, undefined, true, { texted: true }],
    // Keys, switch off, text failed or held back by the cap: still no link.
    [false, true, undefined, false, { texted: false }],
    [true, true, undefined, false, { texted: false }],
  ];

  for (const [production, smsConfigured, onScreenSwitch, texted, answer] of table) {
    assert.deepEqual(
      startAnswer({ link, texted, smsConfigured, onScreenSwitch, production }),
      answer,
      `${production} ${smsConfigured} ${onScreenSwitch} ${texted}`,
    );
  }
});

test("only exactly `true` turns the switch on", () => {
  for (const onScreenSwitch of ["", "1", "TRUE", "yes", " true"]) {
    assert.deepEqual(
      startAnswer({ link, texted: false, smsConfigured: true, onScreenSwitch, production: false }),
      {
        texted: false,
      },
    );
  }
});
