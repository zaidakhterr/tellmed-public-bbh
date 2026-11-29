import assert from "node:assert/strict";
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { sonnerModule, withoutInsertedStyles } from "./sonnerStyles.ts";

const head = [
  "'use client';",
  "function __insertCSS(code) {",
  "  if (!code || typeof document == 'undefined') return",
  "  let style = document.createElement('style')",
  "}",
  "",
  "import React from 'react';",
].join("\n");

test("the one __insertCSS call is taken out, the rest of the module stays", () => {
  const css = String.raw`[data-sonner-toaster][dir=ltr]{--a:\"x\"}@media (max-width:600px){[data-sonner-toaster]{left:0}}`;
  const code = `${head}\n__insertCSS("${css}")\n\nconst Toaster = 1;\n`;
  const out = withoutInsertedStyles(code);

  assert.ok(!out.includes('__insertCSS("'));
  assert.ok(!out.includes("data-sonner-toaster"));
  assert.ok(out.startsWith(head));
  assert.ok(out.includes("const Toaster = 1;"));
});

test("no call, or two, fails the build", () => {
  assert.throws(() => withoutInsertedStyles(`${head}\nconst Toaster = 1;\n`), /found 0/);
  assert.throws(
    () => withoutInsertedStyles(`${head}\n__insertCSS("a{}")\n__insertCSS("b{}")\n`),
    /found 2/,
  );
});

test("the installed sonner has exactly the call the build takes out, and its stylesheet", () => {
  const sonner = realpathSync(join(import.meta.dirname, "../node_modules/sonner"));
  const file = join(sonner, "dist/index.mjs");

  assert.match(file, sonnerModule);

  const out = withoutInsertedStyles(readFileSync(file, "utf8"));

  assert.ok(!out.includes("[data-sonner-toaster]{"));
  assert.match(readFileSync(join(sonner, "dist/styles.css"), "utf8"), /\[data-sonner-toaster\]/);
});
