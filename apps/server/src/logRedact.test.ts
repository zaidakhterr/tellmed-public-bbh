import assert from "node:assert/strict";
import { test } from "node:test";
import { redactTokens } from "./logRedact.ts";

const token = "c2lnbi1pbi10b2tlbi1mb3ItdGVzdHM";

test("the request log shows a sign-in link without its token, keeping method, status and time", () => {
  assert.equal(
    redactTokens(`<-- GET /api/patient/link/${token}`),
    "<-- GET /api/patient/link/[token]",
  );
  assert.equal(
    redactTokens(`--> GET /api/patient/link/${token} \u001b[33m302\u001b[0m 4ms`),
    "--> GET /api/patient/link/[token] \u001b[33m302\u001b[0m 4ms",
  );
  assert.equal(
    redactTokens(`--> GET /api/patient/link/${token}?x=1 401 2ms`),
    "--> GET /api/patient/link/[token]?x=1 401 2ms",
  );
});

test("a texted link quoted in an error message loses its token too", () => {
  const line = redactTokens(
    `sms failed: bad text "Your TellMed link: https://a.test/api/patient/link/${token}"`,
  );

  assert.equal(line.includes(token), false);
  assert.match(line, /https:\/\/a\.test\/api\/patient\/link\/\[token\]"/);
});

test("other paths are left as they are", () => {
  for (const line of [
    "--> POST /api/patient/start 200 30ms",
    "<-- GET /api/patient/link/",
    "<-- GET /c/demo",
  ]) {
    assert.equal(redactTokens(line), line);
  }
});
