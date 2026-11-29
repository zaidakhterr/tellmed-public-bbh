import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { contentSecurityPolicy, inlineScriptHashes } from "./csp.ts";

function sha(text: string) {
  return `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`;
}

function directives(policy: string) {
  return new Map(
    policy.split("; ").map((directive) => {
      const [name = "", ...sources] = directive.split(" ");

      return [name, sources];
    }),
  );
}

test("every inline script is hashed from its exact text, a script with src is not", () => {
  const early = "\n      (function () { fetch('/api/patient/me'); })();\n    ";
  const preload = "(function(){var p=location.pathname})()";

  const html = [
    "<head>",
    `<script>${early}</script>`,
    '<script type="module" crossorigin src="/assets/index-abc.js"></script>',
    `<script>${preload}</script>`,
    "</head>",
  ].join("\n");

  assert.deepEqual(inlineScriptHashes(html), [sha(early), sha(preload)]);
  assert.deepEqual(inlineScriptHashes(""), []);
});

test("the hash is the one a browser computes (the CSP spec's example)", () => {
  // From the CSP Level 3 spec: <script>alert('Hello, world.');</script>
  assert.deepEqual(inlineScriptHashes("<script>alert('Hello, world.');</script>"), [
    "'sha256-qznLcsROx4GACP2dm0UCKCzCG+HiZ1guq6ZZDob/Tng='",
  ]);
});

test("scripts run only from this origin, the given hashes and the worklet's blob", () => {
  const policy = directives(contentSecurityPolicy(["'sha256-a'", "'sha256-b'"]));

  assert.deepEqual(policy.get("script-src"), ["'self'", "'sha256-a'", "'sha256-b'", "blob:"]);
  assert.deepEqual(policy.get("default-src"), ["'self'"]);
  assert.deepEqual(policy.get("connect-src"), ["'self'", "wss://api.gradium.ai"]);
  assert.deepEqual(policy.get("object-src"), ["'none'"]);
  assert.deepEqual(policy.get("frame-ancestors"), ["'none'"]);
  assert.deepEqual(policy.get("base-uri"), ["'self'"]);
  assert.deepEqual(policy.get("form-action"), ["'self'"]);

  const all = contentSecurityPolicy([]);

  for (const loose of ["'unsafe-eval'", "'wasm-unsafe-eval'", "*", "https:", "data:"]) {
    assert.ok(!all.split(/[ ;]+/).includes(loose), loose);
  }

  assert.ok(!policy.get("script-src")?.includes("'unsafe-inline'"));
});

test("styles come from this origin only: nothing inline, no split into element and attribute", () => {
  const policy = contentSecurityPolicy(["'sha256-a'"]);

  assert.deepEqual(directives(policy).get("style-src"), ["'self'"]);
  assert.ok(!policy.includes("'unsafe-inline'"));
  assert.ok(!policy.includes("unsafe-hashes"));
  assert.deepEqual(
    [...directives(policy).keys()].filter((name) => name.startsWith("style-src-")),
    [],
  );
});
