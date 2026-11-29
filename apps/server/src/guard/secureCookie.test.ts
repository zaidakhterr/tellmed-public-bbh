import assert from "node:assert/strict";
import { test } from "node:test";
import { type CookieTransport, secureCookie } from "./secureCookie.ts";

const plain: CookieTransport = {
  production: false,
  url: "http://localhost:8787/api/clinic/login",
  forwardedProto: undefined,
  cfVisitor: undefined,
};

test("a session cookie is Secure in production and whenever the request came over HTTPS", () => {
  assert.equal(secureCookie(plain), false, "plain HTTP on localhost keeps the cookie usable");
  assert.equal(secureCookie({ ...plain, production: true }), true);
  assert.equal(secureCookie({ ...plain, url: "https://app.example/api/clinic/login" }), true);
  assert.equal(secureCookie({ ...plain, forwardedProto: "https" }), true);
  assert.equal(secureCookie({ ...plain, forwardedProto: "HTTPS, http" }), true);
  assert.equal(secureCookie({ ...plain, forwardedProto: "http" }), false);
  assert.equal(secureCookie({ ...plain, cfVisitor: '{"scheme":"https"}' }), true);
  assert.equal(secureCookie({ ...plain, cfVisitor: '{"scheme":"http"}' }), false);
});
