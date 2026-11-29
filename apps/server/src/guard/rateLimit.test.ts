import assert from "node:assert/strict";
import { test } from "node:test";
import { addressHeader, clientAddress, createLimiter, limitsOn, rateLimits } from "./rateLimit.ts";

const window = { limit: 3, windowMs: 1000 };

test("a key gets its requests, then a refusal that says when to come back", () => {
  const limiter = createLimiter(window);

  assert.deepEqual(limiter.take("a", 0), { ok: true });
  assert.deepEqual(limiter.take("a", 100), { ok: true });
  assert.deepEqual(limiter.take("a", 200), { ok: true });
  assert.deepEqual(limiter.take("a", 300), { ok: false, retryAfterSeconds: 1 });
  assert.deepEqual(limiter.take("b", 300), { ok: true }, "another key is not held back");
});

test("the window slides: one request frees up as the oldest ages out", () => {
  const limiter = createLimiter({ limit: 2, windowMs: 10_000 });

  limiter.take("a", 0);
  limiter.take("a", 4000);
  assert.deepEqual(limiter.take("a", 5000), { ok: false, retryAfterSeconds: 5 });
  assert.deepEqual(limiter.take("a", 10_001), { ok: true });
  assert.deepEqual(limiter.take("a", 10_002), { ok: false, retryAfterSeconds: 4 });
});

test("a refused request is not counted", () => {
  const limiter = createLimiter(window);

  for (const at of [0, 10, 20]) limiter.take("a", at);

  for (let at = 30; at < 1000; at += 30) assert.equal(limiter.take("a", at).ok, false);

  assert.equal(limiter.take("a", 1001).ok, true, "counted from the requests that went through");
});

test("blocked and hit count only the outcomes the caller records", () => {
  const limiter = createLimiter({ limit: 2, windowMs: 1000 });

  for (let at = 0; at < 50; at++) assert.equal(limiter.blocked("a", at).ok, true);

  limiter.hit("a", 50);
  limiter.hit("a", 60);
  assert.equal(limiter.blocked("a", 70).ok, false);
  assert.equal(limiter.blocked("a", 1061).ok, true);
});

test("keys whose window has passed are dropped", () => {
  const limiter = createLimiter(window);

  for (let key = 0; key < 100; key++) limiter.take(`k${key}`, key);

  assert.equal(limiter.size(), 100);
  limiter.take("late", 5000);
  assert.equal(limiter.size(), 1);
});

test("no more than the given number of keys is ever kept, the stalest going first", () => {
  const limiter = createLimiter({ limit: 1, windowMs: 1_000_000 }, 10);

  for (let key = 0; key < 50; key++) limiter.take(`k${key}`, key);

  assert.equal(limiter.size(), 10);
  assert.equal(limiter.take("k49", 60).ok, false, "a recent key is kept");
  assert.equal(limiter.take("k0", 60).ok, true, "the stalest key was dropped");
});

test("RATE_LIMITS=off switches the limits off; anything else keeps them", () => {
  assert.equal(limitsOn(undefined), true);
  assert.equal(limitsOn(""), true);
  assert.equal(limitsOn("on"), true);
  assert.equal(limitsOn("off"), false);
  assert.equal(limitsOn(" OFF "), false);
});

test("a client's address header is believed only when the deployment names it", () => {
  assert.equal(addressHeader(undefined), undefined);
  assert.equal(addressHeader(""), undefined);
  assert.equal(addressHeader("  "), undefined);
  assert.equal(addressHeader("CF-Connecting-IP"), "cf-connecting-ip");
  assert.equal(addressHeader(" X-Real-IP "), "x-real-ip");
  assert.equal(addressHeader("not a header"), undefined);
  assert.equal(addressHeader("x".repeat(65)), undefined);
});

test("the address is the proxy's when given, else the socket's, and never long", () => {
  assert.equal(clientAddress("203.0.113.7", "127.0.0.1"), "203.0.113.7");
  assert.equal(clientAddress(undefined, "127.0.0.1"), "127.0.0.1");
  assert.equal(clientAddress(" ", "::1"), "::1");
  assert.equal(clientAddress(undefined, undefined), "unknown");
  assert.equal(clientAddress("x".repeat(500), undefined).length, 64);
});

test("the table holds the agreed limits", () => {
  assert.equal(rateLimits.patientStart.limit, 120);
  assert.equal(rateLimits.staffLogin.limit, 120);
  assert.equal(rateLimits.staffLoginFailures.limit, 8);
  assert.equal(rateLimits.demoLogin.limit, 300);
  assert.equal(rateLimits.writes.limit, 3000);

  for (const limit of Object.values(rateLimits)) assert.equal(limit.windowMs, 600_000);
});

test("an attempt counted first and given back costs nothing; many at once can't all pass", () => {
  const limiter = createLimiter({ limit: 3, windowMs: 1000 });

  // Three logins in flight at once each count before their password is checked: a fourth is
  // refused even though none has finished.
  for (let at = 0; at < 3; at++) assert.equal(limiter.take("a", at).ok, true);
  assert.equal(limiter.take("a", 3).ok, false, "the fourth at once is refused");

  // All three were right: each gives its attempt back.
  for (let at = 0; at < 3; at++) limiter.release("a", at);
  assert.equal(limiter.size(), 0);

  for (let at = 10; at < 13; at++) assert.equal(limiter.take("a", at).ok, true);

  limiter.release("a", 99);
  assert.equal(limiter.take("a", 14).ok, false, "releasing a time never counted gives nothing");
});

test("filling the table with new keys can't push out a blocked or nearly blocked key", () => {
  const limiter = createLimiter({ limit: 8, windowMs: 1_000_000 }, 100);

  for (let at = 0; at < 8; at++) limiter.hit("victim", at);

  for (let at = 8; at < 12; at++) limiter.hit("half", at);
  assert.equal(limiter.blocked("victim", 20).ok, false);

  // Ten thousand one-hit keys (other emails), each newer than the victim's hits.
  for (let key = 0; key < 10_000; key++) limiter.hit(`filler${key}`, 100 + key);

  assert.equal(limiter.size(), 100);
  assert.equal(limiter.blocked("victim", 20_000).ok, false, "the blocked key is still blocked");
  limiter.hit("half", 20_001);
  limiter.hit("half", 20_002);
  limiter.hit("half", 20_003);
  limiter.hit("half", 20_004);
  assert.equal(limiter.blocked("half", 20_005).ok, false, "the half-way key kept its count");
});
