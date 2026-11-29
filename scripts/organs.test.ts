import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { nodeGroups, placedPathTag, placePath } from "./organs/compose.ts";
import { organOutputs, organsFolder } from "./organs/outputs.ts";

test("absolute coordinates move and scale, relative ones only scale", () => {
  const matrix = [0.5, 0, 0, 0.5, 10, -20];

  assert.equal(placePath("M0 0L10 20H4V6Z", matrix), "M10 -20L15 -10H12V-17Z");
  assert.equal(placePath("m2 2l4 -4h2v2c1 1 2 2 4 4z", matrix), "m1 1l2 -2h1v1c0.5 0.5 1 1 2 2z");
  // A repeated pair after a moveto is a lineto.
  assert.equal(placePath("M0 0 10 10", matrix), "M10 -20L15 -15");
});

test("a placement that rotates or stretches, and an arc, are refused", () => {
  assert.throws(() => placePath("M0 0", [1, 0.2, 0, 1, 0, 0]));
  assert.throws(() => placePath("M0 0", [1, 0, 0, 2, 0, 0]));
  assert.throws(() => placePath("M0 0A1 1 0 0 1 2 2", [1, 0, 0, 1, 0, 0]));
});

test("a node's paths are found inside its inner groups, and only its own", () => {
  const svg =
    '<svg><g data-node="liver"><g id="x"><path d="M0 0"/></g><path d="M1 1"/></g><g data-node="heart"><path d="M2 2"/></g></svg>';

  const groups = nodeGroups(svg);

  assert.deepEqual(groups.get("liver"), ['<path d="M0 0"/>', '<path d="M1 1"/>']);
  assert.deepEqual(groups.get("heart"), ['<path d="M2 2"/>']);
});

test("a placed path keeps its paint, scales its stroke and drops ids", () => {
  const tag = '<path id="a" fill="#b0675a" stroke="#6e332c" stroke-width="2" d="M0 0L2 2"/>';

  assert.equal(
    placedPathTag(tag, [0.5, 0, 0, 0.5, 1, 1]),
    '<path fill="#b0675a" stroke="#6e332c" stroke-width="1" d="M1 1L2 2"/>',
  );
});

test("the organ layers in apps/web are what `pnpm organs` writes from the playground's data", async () => {
  for (const [name, composed] of await organOutputs()) {
    assert.equal(
      await readFile(join(organsFolder, name), "utf8"),
      composed.svg,
      `${name} is out of date`,
    );
  }
});

/** The box of an organ's drawn points in a written figure, on the frame. */
async function drawnBox(file: string, organ: string) {
  const svg = await readFile(join(organsFolder, file), "utf8");

  const points = [...svg.matchAll(new RegExp(`<g data-part="${organ}"[^>]*>(.*?)</g>`, "g"))]
    .flatMap((group) => [...(group[1] ?? "").matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)])
    .map((match) => ({ x: Number(match[1]), y: Number(match[2]) }));

  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);

  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function near(actual: number[], box: number[], slack = 0.5) {
  const [x = 0, y = 0, width = 0, height = 0] = box;
  const expected = [x, y, x + width, y + height];

  actual.forEach((value, index) => {
    assert.ok(Math.abs(value - (expected[index] ?? 0)) < slack, `${actual} against ${expected}`);
  });
}

test("organs land where the playground's manifest boxes them, through each file's placement", async () => {
  // Drawn on the frame itself (unions) and placed from a tile at scale 0.0829 (deep-upper).
  near(await drawnBox("organs.svg", "liver"), [-32.72, 127.74, 59.49, 44.58]);
  near(await drawnBox("organs.svg", "right-kidney"), [-21.02, 159.59, 12.07, 29.47]);
  near(await drawnBox("organs-back.svg", "right-kidney"), [8.88, 160.57, 15.3, 28.64]);
});

test("each view names its organs once, with the body outline under them, and no male-only organ", async () => {
  for (const [name, composed] of await organOutputs()) {
    assert.ok(composed.parts.length > 30, `${name}: ${composed.parts.length} organs`);
    assert.ok(composed.parts.some((part) => part.id === "liver"));
    assert.ok(!composed.parts.some((part) => /prostate|testis/.test(part.id)));
    assert.match(composed.svg, /<g data-role="underlay"[^>]*><path d="M/);
  }
});
