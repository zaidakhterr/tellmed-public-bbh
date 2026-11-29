import assert from "node:assert/strict";
import { test } from "node:test";
import { hc } from "hono/client";
import { type AppType, app } from "../app.ts";
import { isUuid } from "./store.ts";

const client = hc<AppType>("http://test", {
  fetch: (input: string | URL | Request, init?: RequestInit) => app.request(input, init),
}).api;

const intakeId = "5eed0000-0000-4000-8000-000500000003";

test("pins need a signed-in patient or staff member", async () => {
  const read = await client.pins[":intakeId"].$get({ param: { intakeId } });

  const write = await client.pins[":intakeId"].$put({
    param: { intakeId },
    json: { pins: [{ view: "front", x: 0.5, y: 0.5, part: null, layer: "muscles", note: null }] },
  });

  assert.equal(read.status, 401);
  assert.equal(write.status, 401);
});

test("only uuids reach the database as intake ids", () => {
  assert.equal(isUuid(intakeId), true);
  assert.equal(isUuid("1 or 1=1"), false);
  assert.equal(isUuid(""), false);
});
