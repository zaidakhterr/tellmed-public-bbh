import assert from "node:assert/strict";
import { test } from "node:test";
import { ownerAccess } from "./writable.ts";

test("the owner writes marks only while the intake is open", () => {
  assert.equal(ownerAccess("open"), "write");
  assert.equal(ownerAccess("completed"), "closed");
  assert.equal(ownerAccess("emergency"), "closed");
  assert.equal(ownerAccess("anything else"), "closed");
});
