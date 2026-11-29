import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatPath,
  keptIndices,
  moved,
  outlineCrossing,
  parsePath,
  readAtlasSvg,
  simplified,
  startedAt,
} from "./atlas.ts";

test("a path moves through the tile's matrix, control points included", () => {
  const path = moved(parsePath("M10 20L30 20C30 30 40 30 40 20Z"), [0.5, 0, 0, 0.5, -1, 2]);

  assert.deepEqual(path, [
    { command: "M", to: { x: 4, y: 12 } },
    { command: "L", to: { x: 14, y: 12 } },
    { command: "C", first: { x: 14, y: 17 }, second: { x: 19, y: 17 }, to: { x: 19, y: 12 } },
    { command: "Z" },
  ]);
});

test("commands the atlas never uses are refused", () => {
  assert.throws(() => parsePath("M0 0l1 1"), /not one the atlas uses/);
  assert.throws(() => parsePath("M0 0A1 1 0 0 1 2 2"), /not one the atlas uses/);
});

test("straight runs are thinned, curves and corners stay", () => {
  const line = Array.from({ length: 11 }, (_unused, index) => ({ x: index, y: 0 }));

  assert.deepEqual(keptIndices(line, 0.1), [0, 10]);

  const path = parsePath("M0 0L1 0.01L2 0L2 5C3 6 4 6 5 5Z");

  assert.deepEqual(simplified(path, 0.1), [
    { command: "M", to: { x: 0, y: 0 } },
    { command: "L", to: { x: 2, y: 0 } },
    { command: "L", to: { x: 2, y: 5 } },
    { command: "C", first: { x: 3, y: 6 }, second: { x: 4, y: 6 }, to: { x: 5, y: 5 } },
    { command: "Z" },
  ]);
});

test("relative output rounds each absolute point, so nothing drifts", () => {
  const steps = Array.from({ length: 100 }, (_unused, index) => `L${(index + 1) * 0.04} 0`);
  const text = formatPath(parsePath(`M0 0${steps.join("")}`), 1);
  const deltas = [...text.slice(text.indexOf("l") + 1).matchAll(/-?(?:\d+\.?\d*|\.\d+)/g)];
  let total = 0;

  deltas.forEach((match, index) => {
    if (index % 2 === 0) total += Number(match[0]);
  });

  assert.equal(Math.round(total * 10) / 10, 4);
  assert.equal(formatPath(parsePath("M1.25 2L1.5 2.25Z"), 1), "m1.3 2l.2.3z");
});

test("two outlines that cross give one start point on both", () => {
  const first = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
  ];

  const second = first.map((point) => ({ x: point.x + 5, y: point.y + 5 }));
  const found = outlineCrossing(first, second, () => true);

  assert.deepEqual(found?.point, { x: 10, y: 5 });
  assert.deepEqual(startedAt(first, found?.firstEdge ?? 0, { x: 10, y: 5 })[0], { x: 10, y: 5 });
});

test("a stitched file is read into tiles of named and unnamed paths on the frame", () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><title>T</title>
<g data-tile="knee" transform="matrix(0.5 0 0 0.5 10 0)">
<g data-part="right-patella" data-name="Right patella" data-fma="FMA:1"><g id="a"><!--patella--><path fill="#fff" stroke="#000" d="M0 0L2 0L2 2Z"/></g></g>
<g data-role="unmatched" data-keep="" class="unchecked" data-status="weak" data-nearest="right-femur"><path fill="#fff" stroke="#000" d="M4 4L6 4Z"/></g>
</g></svg>`;

  const file = readAtlasSvg(svg, "regions");

  assert.equal(file.tiles.length, 1);
  assert.equal(file.tiles[0]?.id, "knee");
  assert.deepEqual(
    file.tiles[0]?.pieces.map((piece) => piece.owner),
    [
      { kind: "part", id: "right-patella", name: "Right patella", fma: "FMA:1" },
      { kind: "unmatched", nearest: "right-femur", status: "weak" },
    ],
  );
  assert.deepEqual(file.tiles[0]?.pieces[0]?.paths[0]?.segments[1], {
    command: "L",
    to: { x: 11, y: 0 },
  });
});
