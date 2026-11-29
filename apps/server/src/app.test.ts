import assert from "node:assert/strict";
import { test } from "node:test";
import { hc } from "hono/client";
import { type AppType, app, maxBodyBytes } from "./app.ts";

// The web client's view of the server: requests go straight to the app, no network.
const client = hc<AppType>("http://test", {
  fetch: (input: string | URL | Request, init?: RequestInit) => app.request(input, init),
}).api;

test("a route mounted with .route() keeps its types in the typed client", async () => {
  const response = await client.voice.ping.$get();
  const body: { ok: boolean } = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(body, { ok: true });
});

test("/api/health lists only the partners TellMed uses", async () => {
  const response = await client.health.$get();
  const body = await response.json();

  assert.equal(body.ok, true);
  assert.deepEqual(Object.keys(body.partners).sort(), [
    "aikido",
    "espresso",
    "gemini",
    "gradium",
    "postgres",
    "vonage",
  ]);
});

test("the clinic's appointments answer 401 without a staff cookie", async () => {
  const list = await client.clinic.appointments.$get();

  const one = await client.clinic.appointments[":id"].$get({
    param: { id: "5eed0000-0000-4000-8000-000900000001" },
  });

  assert.equal(list.status, 401);
  assert.equal(one.status, 401);
});

test("/api/voice/token needs a signed-in patient or staff member", async () => {
  const response = await client.voice.token.$post();

  assert.equal(response.status, 401);
});

test("signing a patient out answers 204 and clears the cookie, also when signed out", async () => {
  const response = await client.patient.logout.$post();
  const cookie = response.headers.get("set-cookie") ?? "";

  assert.equal(response.status, 204);
  assert.match(cookie, /^tm_patient=;/);
  assert.match(cookie, /Max-Age=0/);
  assert.match(cookie, /Path=\//);
});

test("a patient's sign-out leaves a staff session alone", async () => {
  const response = await client.patient.logout.$post(undefined, {
    headers: { cookie: "tm_staff=staff-session-token" },
  });

  const cookies = response.headers.getSetCookie();

  assert.equal(response.status, 204);
  assert.equal(
    cookies.some((each) => each.startsWith("tm_staff=")),
    false,
  );
});

test("/api/patient/me answers 401 without a session", async () => {
  const response = await client.patient.me.$get();

  assert.equal(response.status, 401);
});

test("a body that is not JSON is a 400, not a 500", async () => {
  const response = await app.request("/api/clinic/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{",
  });

  assert.equal(response.status, 400);
});

test("a body over 1 MB is refused with 413 before any route reads it", async () => {
  const response = await app.request("/api/clinic/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "x".repeat(maxBodyBytes), password: "y" }),
  });

  assert.equal(response.status, 413);
});

test("the largest body the pins editor sends stays under the limit", () => {
  // A coordinate as long as a double prints (17 characters).
  const point = [0.1234567890123456, 0.9876543210987654];

  const strokes = Array.from({ length: 40 }, () => ({
    view: "front",
    points: Array.from({ length: 200 }, () => point),
  }));

  const pins = Array.from({ length: 50 }, () => ({
    view: "back",
    x: point[0],
    y: point[1],
    part: "p".repeat(80),
    layer: "l".repeat(80),
    note: "n".repeat(500),
  }));

  assert.ok(new TextEncoder().encode(JSON.stringify({ pins, strokes })).length < maxBodyBytes / 2);
});

test("API answers are never stored by the browser, refusals included", async () => {
  const health = await app.request("/api/health");
  const signedOut = await app.request("/api/patient/me");

  assert.equal(health.headers.get("cache-control"), "no-store");
  assert.equal(signedOut.headers.get("cache-control"), "no-store");
});
