import assert from "node:assert/strict";
import { test } from "node:test";
import { parseOrigin, smsOrigin } from "./smsOrigin.ts";

test("PUBLIC_ORIGIN must be a plain http(s) origin", () => {
  assert.equal(parseOrigin("https://clinic.example.test"), "https://clinic.example.test");
  assert.equal(parseOrigin(" https://clinic.example.test/ "), "https://clinic.example.test");
  assert.equal(parseOrigin("http://127.0.0.1:8787"), "http://127.0.0.1:8787");

  for (const bad of [
    undefined,
    "",
    "clinic.example.test",
    "ftp://clinic.example.test",
    "javascript:alert(1)",
    "https://clinic.example.test/path",
    "https://clinic.example.test/?q=1",
    "https://clinic.example.test/#x",
    "https://user:pass@clinic.example.test",
  ]) {
    assert.equal(parseOrigin(bad), undefined, String(bad));
  }
});

test("the texted link uses PUBLIC_ORIGIN when it is set, in production or not", () => {
  for (const production of [true, false]) {
    assert.equal(
      smsOrigin({
        publicOrigin: "https://clinic.example.test",
        production,
        requestUrl: "http://10.0.0.5:8080/api/patient/start",
      }),
      "https://clinic.example.test",
    );
  }
});

test("without PUBLIC_ORIGIN, production sends no text and development uses the request's URL", () => {
  for (const publicOrigin of [undefined, "", "not an origin"]) {
    assert.equal(
      smsOrigin({
        publicOrigin,
        production: true,
        requestUrl: "http://10.0.0.5:8080/api/patient/start",
      }),
      undefined,
    );
    assert.equal(
      smsOrigin({
        publicOrigin,
        production: false,
        requestUrl: "http://localhost:8787/api/patient/start",
      }),
      "http://localhost:8787",
    );
  }
});

test("in production an http PUBLIC_ORIGIN counts as unset: no text", () => {
  assert.equal(
    smsOrigin({
      publicOrigin: "http://clinic.example.test",
      production: true,
      requestUrl: "https://clinic.example.test/api/patient/start",
    }),
    undefined,
  );
  assert.equal(
    smsOrigin({
      publicOrigin: "http://127.0.0.1:8787",
      production: false,
      requestUrl: "http://10.0.0.5:8080/api/patient/start",
    }),
    "http://127.0.0.1:8787",
  );
});

test("without PUBLIC_ORIGIN, development uses the request's URL only on a loopback host", () => {
  const table: [requestUrl: string, origin: string | undefined][] = [
    ["http://localhost:8787/api/patient/start", "http://localhost:8787"],
    ["http://LOCALHOST:8787/api/patient/start", "http://localhost:8787"],
    ["http://127.0.0.1:5173/api/patient/start", "http://127.0.0.1:5173"],
    ["http://[::1]:8787/api/patient/start", "http://[::1]:8787"],
    // Any other host name is the caller's Host header: no text.
    ["http://attacker.example.test/api/patient/start", undefined],
    ["http://localhost.attacker.example.test/api/patient/start", undefined],
    ["http://10.0.0.5:8080/api/patient/start", undefined],
    ["http://127.0.0.2:8787/api/patient/start", undefined],
  ];

  for (const [requestUrl, origin] of table) {
    assert.equal(
      smsOrigin({ publicOrigin: undefined, production: false, requestUrl }),
      origin,
      requestUrl,
    );
  }
});
