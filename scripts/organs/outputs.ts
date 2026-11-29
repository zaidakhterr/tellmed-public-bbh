import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { type ComposedView, composeView, playgroundManifest, type View } from "./compose.ts";

const repoRoot = join(import.meta.dirname, "..", "..");

export const playgroundAtlas = join(repoRoot, "f13-diagram", "playground", "public");

export const organsFolder = join(repoRoot, "apps", "web", "src", "atlas", "organs");

const layerIds: Record<View, string> = { front: "organs", back: "organs-back" };

/** One SVG per view, by file name (`organs.svg`, `organs-back.svg`), and the organs each names. */
export async function organOutputs() {
  const manifest = playgroundManifest.parse(
    JSON.parse(await readFile(join(playgroundAtlas, "atlas", "manifest.json"), "utf8")),
  );

  const read = (url: string) => readFileSync(join(playgroundAtlas, url), "utf8");
  const outputs = new Map<string, ComposedView>();

  for (const view of ["front", "back"] as const) {
    outputs.set(`${layerIds[view]}.svg`, composeView(manifest, view, read));
  }

  return outputs;
}
