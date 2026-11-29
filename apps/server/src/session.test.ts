import assert from "node:assert/strict";
import { test } from "node:test";
import { hashPassword, hashToken, newToken, verifyPassword } from "./session.ts";

test("a staff password verifies, a wrong one does not", async () => {
  const stored = await hashPassword("tellmed-demo");

  assert.match(stored, /^scrypt\$/);
  assert.equal(await verifyPassword("tellmed-demo", stored), true);
  assert.equal(await verifyPassword("wrong", stored), false);
});

test("tokens are 32 random bytes and only their hash is stored", () => {
  const token = newToken();

  assert.equal(Buffer.from(token, "base64url").length, 32);
  assert.notEqual(newToken(), token);
  assert.equal(hashToken(token), hashToken(token));
  assert.notEqual(hashToken(token), token);
});
