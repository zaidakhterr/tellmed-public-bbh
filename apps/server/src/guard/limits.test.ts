import assert from "node:assert/strict";
import { test } from "node:test";
import { app } from "../app.ts";
import { rateLimits } from "./rateLimit.ts";

// Through the whole app, with no database: the guards answer before any route runs, and the
// bodies below are ones the validators refuse (400) before any query.

test("the start after the limit is 429 with Retry-After; another address still passes", async () => {
  // The limits are on whatever the shell running the tests says, and the proxy's header counts.
  delete process.env.RATE_LIMITS;
  process.env.CLIENT_ADDRESS_HEADER = "CF-Connecting-IP";

  const start = (address: string) =>
    app.request("/api/patient/start", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": address },
      body: "{}",
    });

  for (let n = 0; n < rateLimits.patientStart.limit; n++) {
    assert.equal((await start("192.0.2.10")).status, 400);
  }

  const refused = await start("192.0.2.10");

  assert.equal(refused.status, 429);
  assert.match(await refused.text(), /"code":"rate_limited"/);
  assert.ok(Number(refused.headers.get("retry-after")) > 0);
  assert.equal((await start("192.0.2.11")).status, 400, "another address is not held back");

  process.env.RATE_LIMITS = "off";

  try {
    assert.equal((await start("192.0.2.10")).status, 400, "RATE_LIMITS=off lets it through");
  } finally {
    delete process.env.RATE_LIMITS;
    delete process.env.CLIENT_ADDRESS_HEADER;
  }
});

test("with no proxy named, a made-up address header gets no fresh allowance", async () => {
  delete process.env.RATE_LIMITS;
  delete process.env.CLIENT_ADDRESS_HEADER;

  const login = (address: string) =>
    app.request("/api/clinic/login", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": address },
      body: "{}",
    });

  for (let n = 0; n < rateLimits.staffLogin.limit; n++) {
    assert.equal((await login(`198.51.100.${n % 250}`)).status, 400);
  }

  assert.equal((await login("203.0.113.99")).status, 429, "a new header value is the same client");
});
