// The radius rule: no corner rounder than half the large control's height (24 px). The tokens
// cap every `rounded-*` step; this keeps a screen from going around them.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const src = import.meta.dirname;
const css = readFileSync(join(src, "index.css"), "utf8");

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);

    if (entry.isDirectory()) return sources(path);

    return entry.name.endsWith(".tsx") ? [path] : [];
  });
}

test("the cap is half the large control's height", () => {
  assert.match(css, /--control-lg: 3rem;/);
  assert.match(css, /--radius-max: calc\(var\(--control-lg\) \/ 2\);/);
});

test("every radius step is capped", () => {
  const steps = [...css.matchAll(/^\s*--radius-(sm|md|lg|xl|2xl|3xl|4xl): (.+);$/gm)];

  assert.equal(steps.length, 7);

  for (const [, step, value] of steps) {
    assert.match(value ?? "", /var\(--radius-max\)/, `--radius-${step} is not capped`);
  }
});

test("no screen sets its own radius value", () => {
  // `rounded-[inherit]` (the scroll area) is the only arbitrary value allowed.
  const own = /rounded(?:-[a-z]{1,2})?-\[(?!inherit\])[^\]]+\]/g;

  const found = sources(src).flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(own)].map((m) => `${file}: ${m[0]}`),
  );

  assert.deepEqual(found, []);
});
