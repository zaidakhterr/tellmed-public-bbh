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
