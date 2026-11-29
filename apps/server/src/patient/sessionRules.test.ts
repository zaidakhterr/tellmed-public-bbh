import assert from "node:assert/strict";
import { test } from "node:test";
import { linkExpiry, linkState, sessionExpiry, sessionGood, shouldRenew } from "./sessionRules.ts";

const made = new Date("2026-11-29T08:00:00Z");
const at = (iso: string) => new Date(iso);

test("a link from /start is good for 30 minutes, and more than once", () => {
  const link = { expiresAt: linkExpiry(made) };

  const table: [string, string, "good" | "expired"][] = [
    ["just made", "2026-11-29T08:00:00Z", "good"],
    ["opened by a preview, then tapped", "2026-11-29T08:00:05Z", "good"],
    ["29 minutes on", "2026-11-29T08:29:59Z", "good"],
    ["30 minutes on", "2026-11-29T08:30:00Z", "expired"],
    ["the next day", "2026-11-30T08:00:00Z", "expired"],
  ];

  for (const [name, now, expected] of table) {
    assert.equal(linkState(link, at(now)), expected, name);
  }
});

test("an unknown link is neither good nor expired", () => {
  assert.equal(linkState(undefined, made), "unknown");
});

test("the seed's links last as long as it asks", () => {
  const link = { expiresAt: linkExpiry(made, 24 * 60) };

  assert.equal(linkState(link, at("2026-11-30T07:59:00Z")), "good");
  assert.equal(linkState(link, at("2026-11-30T08:00:00Z")), "expired");
});

test("a session is good for 90 days from its start or last renewal", () => {
  const session = { expiresAt: sessionExpiry(made) };

  const table: [string, string, boolean][] = [
    ["just started", "2026-11-29T08:00:00Z", true],
    ["89 days on", "2027-02-26T08:00:00Z", true],
    ["90 days on", "2027-02-27T08:00:00Z", false],
    ["a year on", "2027-11-29T08:00:00Z", false],
  ];

  for (const [name, now, expected] of table) {
    assert.equal(sessionGood(session, at(now)), expected, name);
  }

  assert.equal(sessionGood(undefined, made), false, "no session row");
});

test("a use more than a day after the last renewal renews the session", () => {
  const session = { expiresAt: sessionExpiry(made), lastSeenAt: made };

  const table: [string, string, boolean][] = [
    ["the same hour", "2026-11-29T08:30:00Z", false],
    ["exactly a day on", "2026-11-30T08:00:00Z", false],
    ["a day and a minute on", "2026-11-30T08:01:00Z", true],
    ["two months on", "2027-01-29T08:00:00Z", true],
    ["past its end", "2027-03-01T08:00:00Z", false],
  ];

  for (const [name, now, expected] of table) {
    assert.equal(shouldRenew(session, at(now)), expected, name);
  }
});

test("someone back every few weeks never has to sign in again", () => {
  let session = { expiresAt: sessionExpiry(made), lastSeenAt: made };
  let now = made;

  for (let visit = 0; visit < 12; visit += 1) {
    now = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);
    assert.equal(sessionGood(session, now), true, `visit ${visit}`);

    if (shouldRenew(session, now)) session = { expiresAt: sessionExpiry(now), lastSeenAt: now };
  }
});
