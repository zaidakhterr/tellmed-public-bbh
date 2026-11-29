import assert from "node:assert/strict";
import { test } from "node:test";
import {
  admitLink,
  type LinkAdmission,
  type LinkAsk,
  linkCanGo,
  maxLiveLinks,
  phoneEnd,
  signInPath,
} from "./linkRules.ts";

const base: LinkAsk = {
  live: 0,
  toNumber: 0,
  total: 0,
  smsConfigured: true,
  hasOrigin: true,
  onScreenSwitch: undefined,
  production: false,
};

test("a GET of the link goes to the sign-in page with the token in the fragment", () => {
  assert.equal(signInPath("demo", "abc_-123"), "/c/demo/sign-in#abc_-123");
  assert.equal(signInPath("a b", "x"), "/c/a%20b/sign-in#x");
});

test("the sign-in page shows only the phone's last two digits", () => {
  assert.equal(phoneEnd("+4915512345642"), "42");
  assert.equal(phoneEnd("+49 155 1234 5607"), "07");
});

test("/start makes a link only when it goes somewhere, and never past five live ones", () => {
  const table: [string, Partial<LinkAsk>, LinkAdmission][] = [
    ["keys: texted", {}, { create: true, text: true }],
    ["keys, cap held, switch off: nothing", { toNumber: 3 }, { create: false, text: false }],
    ["keys, clinic cap held: nothing", { total: 60 }, { create: false, text: false }],
    [
      "keys, cap held, demo switch: shown",
      { toNumber: 3, onScreenSwitch: "true" },
      { create: true, text: false },
    ],
    ["keys, no origin: nothing", { hasOrigin: false }, { create: false, text: false }],
    ["no keys: shown", { smsConfigured: false }, { create: true, text: false }],
    ["no keys, four live: shown", { smsConfigured: false, live: 4 }, { create: true, text: false }],
    [
      "no keys, five live: nothing",
      { smsConfigured: false, live: maxLiveLinks },
      { create: false, text: false },
    ],
    ["keys, five live: nothing", { live: 5 }, { create: false, text: false }],
    [
      "production, no keys, switch off: nothing",
      { production: true, smsConfigured: false },
      { create: false, text: false },
    ],
    [
      "production, no keys, demo switch: nothing, the switch does not count there",
      { production: true, smsConfigured: false, onScreenSwitch: "true" },
      { create: false, text: false },
    ],
    ["production, keys: texted", { production: true }, { create: true, text: true }],
  ];

  for (const [name, change, expected] of table) {
    assert.deepEqual(admitLink({ ...base, ...change }), expected, name);
  }
});

test("a /start whose link could go nowhere writes nothing", () => {
  const table: [string, Partial<LinkAsk>, boolean][] = [
    ["keys and an origin", {}, true],
    ["keys, no origin", { hasOrigin: false }, false],
    ["development, no keys", { smsConfigured: false }, true],
    ["production, no keys", { production: true, smsConfigured: false }, false],
    [
      "production, no keys, demo switch",
      { production: true, smsConfigured: false, onScreenSwitch: "true" },
      false,
    ],
    ["production, keys, no origin", { production: true, hasOrigin: false }, false],
  ];

  for (const [name, change, expected] of table) {
    assert.equal(linkCanGo({ ...base, ...change }), expected, name);
  }
});
