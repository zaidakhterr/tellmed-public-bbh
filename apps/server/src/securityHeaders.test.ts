import assert from "node:assert/strict";
import { test } from "node:test";
import { app } from "./app.ts";
import { securityHeaders } from "./securityHeaders.ts";

test("frames, sniffing and referrers are restricted everywhere", () => {
  for (const production of [true, false]) {
    const headers = securityHeaders(production);

    assert.equal(headers["X-Frame-Options"], "DENY");
    assert.equal(headers["X-Content-Type-Options"], "nosniff");
    assert.equal(headers["Referrer-Policy"], "strict-origin-when-cross-origin");
  }
});

test("HTTPS is required only in production, and for this host alone", () => {
  assert.equal(securityHeaders(false)["Strict-Transport-Security"], undefined);
  assert.equal(securityHeaders(true)["Strict-Transport-Security"], "max-age=31536000");
});

test("an API answer carries the headers, a 404 included", async () => {
  for (const path of ["/api/health", "/api/nothing-here"]) {
    const response = await app.request(path);

    assert.equal(response.headers.get("X-Frame-Options"), "DENY", path);
    assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff", path);
    assert.match(response.headers.get("Content-Security-Policy") ?? "", /frame-ancestors 'none'/);
  }
});

test("the policy is sent, with the given inline scripts' hashes", () => {
  const policy = securityHeaders(true, ["'sha256-x'"])["Content-Security-Policy"];

  assert.match(policy, /script-src 'self' 'sha256-x' blob:/);
});
