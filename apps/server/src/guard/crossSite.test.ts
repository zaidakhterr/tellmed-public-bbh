import assert from "node:assert/strict";
import { test } from "node:test";
import { type CrossSiteRequest, refuseCrossSite } from "./crossSite.ts";

const base: CrossSiteRequest = {
  method: "POST",
  path: "/api/intake/1/turn",
  hasSession: true,
  fetchSite: undefined,
  origin: undefined,
  requestUrl: "http://app.example:8787/api/intake/1/turn",
  publicOrigin: undefined,
};

const cases: [string, Partial<CrossSiteRequest>, boolean][] = [
  ["a write with no Sec-Fetch-Site and no Origin (curl, scripts)", {}, false],
  [
    "a write from the same origin",
    { fetchSite: "same-origin", origin: "http://app.example:8787" },
    false,
  ],
  [
    "a write from another site's page",
    { fetchSite: "cross-site", origin: "https://evil.example" },
    true,
  ],
  ["a write with a foreign Origin and no Sec-Fetch-Site", { origin: "https://evil.example" }, true],
  ["a write with Origin null (a sandboxed frame)", { origin: "null" }, true],
  [
    "a write behind a TLS proxy: https Origin, http URL, same host",
    { origin: "https://app.example:8787" },
    false,
  ],
  ["a write from another port on the same host name", { origin: "http://app.example:9999" }, true],
  [
    "a write from PUBLIC_ORIGIN reaching the server at another host",
    { origin: "https://tellmed.example", publicOrigin: "https://tellmed.example" },
    false,
  ],
  [
    "a write from a look-alike of PUBLIC_ORIGIN",
    { origin: "https://tellmed.example.evil.example", publicOrigin: "https://tellmed.example" },
    true,
  ],
  [
    "a write from a same-site subdomain with a foreign Origin",
    { fetchSite: "same-site", origin: "https://other.app.example" },
    true,
  ],
  [
    "a cross-site write without a cookie (login, start)",
    { hasSession: false, fetchSite: "cross-site" },
    true,
  ],
  [
    "a foreign-Origin write without a cookie",
    { hasSession: false, origin: "https://evil.example" },
    true,
  ],
  [
    "a cross-site GET with a cookie (the report GET)",
    { method: "GET", path: "/api/clinic/appointments/1", fetchSite: "cross-site" },
    true,
  ],
  [
    "a cross-site GET without a cookie",
    { method: "GET", hasSession: false, fetchSite: "cross-site" },
    false,
  ],
  ["a same-origin GET with a cookie", { method: "GET", fetchSite: "same-origin" }, false],
  [
    "a GET with a foreign Origin but no Sec-Fetch-Site",
    { method: "GET", origin: "https://evil.example" },
    false,
  ],
  [
    "the sign-in link tapped in a message app",
    { method: "GET", path: "/api/patient/link/abc", fetchSite: "cross-site" },
    false,
  ],
  [
    "a write to the sign-in link path is not exempt",
    { path: "/api/patient/link/abc", fetchSite: "cross-site" },
    true,
  ],
  ["the header in another case", { fetchSite: "Cross-Site" }, true],
  ["a lower-case method", { method: "delete", origin: "https://evil.example" }, true],
];

for (const [name, change, refused] of cases) {
  test(`${refused ? "refused" : "passes"}: ${name}`, () => {
    assert.equal(refuseCrossSite({ ...base, ...change }), refused);
  });
}
