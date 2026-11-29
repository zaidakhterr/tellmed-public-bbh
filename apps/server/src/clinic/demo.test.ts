import assert from "node:assert/strict";
import { test } from "node:test";
import { app } from "../app.ts";

const someId = "5eed0000-0000-4000-8000-000700000001";

for (const value of [undefined, "", "false", "1", "TRUE"]) {
  test(`the demo account routes answer 404 when DEMO_ACCOUNTS is ${JSON.stringify(value)}`, async () => {
    const before = process.env.DEMO_ACCOUNTS;

    if (value === undefined) delete process.env.DEMO_ACCOUNTS;
    else process.env.DEMO_ACCOUNTS = value;

    try {
      const list = await app.request("/api/clinic/demo-accounts");

      const login = await app.request("/api/clinic/demo-login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: someId }),
      });

      // The gate comes before validation: a bad body is a 404 too, never a 400.
      const bad = await app.request("/api/clinic/demo-login", { method: "POST", body: "{" });

      assert.equal(list.status, 404);
      assert.equal(login.status, 404);
      assert.equal(bad.status, 404);
      assert.equal(login.headers.get("set-cookie"), null);
    } finally {
      if (before === undefined) delete process.env.DEMO_ACCOUNTS;
      else process.env.DEMO_ACCOUNTS = before;
    }
  });
}
