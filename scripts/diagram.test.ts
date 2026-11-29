import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import {
  diagramFolder,
  diagramVersion,
  figureEntry,
  layerEntry,
  loadFrame,
  loadPrompts,
  repoRoot,
  svgPath,
} from "./diagram/lib.ts";

const folder = diagramFolder(diagramVersion);

test("the manifest is what the prompt files and saved SVGs say", async () => {
  const manifest = await import(join(folder, "manifest.ts"));
  const frame = await loadFrame(folder);
  const prompts = await loadPrompts(folder);
  const timings = new Map<string, number>();

  for (const entry of [...manifest.atlasLayers, ...manifest.diagramFigures]) {
    timings.set(entry.id, entry.milliseconds);
  }

  const layers = [];
  const figures = [];

  for (const entry of prompts) {
    const svg = await readFile(join(folder, svgPath(entry)), "utf8");
    const milliseconds = timings.get(entry.id) ?? 0;

    if (entry.kind === "layer") layers.push(layerEntry(entry, svg, frame, milliseconds));
    else figures.push(figureEntry(entry, svg, milliseconds));
  }

  assert.deepEqual(manifest.atlasLayers, layers);
  assert.deepEqual(manifest.diagramFigures, figures);
  assert.deepEqual(manifest.atlasFrame, [
    frame.left,
    frame.top,
    frame.right - frame.left,
    frame.bottom - frame.top,
  ]);
});

test("every saved SVG keeps the hard rules: a viewBox, a title, no scripts, no outside files", async () => {
  for (const entry of await loadPrompts(folder)) {
    const svg = await readFile(join(folder, svgPath(entry)), "utf8");

    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]* viewBox="/, entry.id);
    assert.match(svg, /<title[^>]*>[^<]+<\/title>/, entry.id);
    assert.doesNotMatch(svg, /<script|<image|<foreignObject| on[a-z]+=/i, entry.id);
    assert.doesNotMatch(svg, /href="(?!#)/, entry.id);
  }
});

test("the app shows the version the generator writes", async () => {
  const app = await readFile(join(repoRoot, "apps/web/src/atlas/manifest.ts"), "utf8");
  const named = [...app.matchAll(/\.\.\/f13-diagram\/([^/]+)\//g)].map((match) => match[1]);

  assert.equal(named.length, 3);
  assert.deepEqual(new Set(named), new Set([diagramVersion]));
});
