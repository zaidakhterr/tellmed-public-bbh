import assert from "node:assert/strict";
import { test } from "node:test";
import { app } from "../app.ts";

// Through the whole app, with no database: the guards answer before any route runs,, and the
// bodies below are ones the validators refuse (400) before any query.

test("a cross-site GET of an appointment with a staff cookie is refused before the route", async () => {
  const response = await app.request(
    "/api/clinic/appointments/5eed0000-0000-4000-8000-000900000001",
    {
      headers: { cookie: "tm_staff=x", "sec-fetch-site": "cross-site" },
    },
  );

  assert.equal(response.status, 403);
  assert.match(await response.text(), /"code":"cross_site"/);
  assert.ok(
    response.headers.get("x-content-type-options"),
    "the refusal carries the security headers",
  );
});

test("a write with a foreign Origin is refused; the app's own Origin and no Origin pass", async () => {
  const post = (headers: Record<string, string>) =>
    app.request("http://app.test/api/patient/start", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: "tm_patient=x", ...headers },
      body: "{}",
    });

  assert.equal((await post({ origin: "https://evil.example" })).status, 403);
  assert.equal(
    (await post({ origin: "http://app.test", "cf-connecting-ip": "198.51.100.1" })).status,
    400,
  );
  assert.equal((await post({ "cf-connecting-ip": "198.51.100.1" })).status, 400);
});

test("the sign-in link opened from another site is not refused by the guard", async () => {
  const response = await app.request("/api/patient/link/not-a-token", {
    headers: { "sec-fetch-site": "cross-site", cookie: "tm_patient=x" },
  });

  assert.notEqual(response.status, 403);
});
