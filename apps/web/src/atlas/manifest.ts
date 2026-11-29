/**
 * The one place the app names the diagram version it shows. The diagrams
 * themselves live in f13-diagram/<version>/ at the repo root (see its README).
 *
 * To switch versions, change the version in the re-export and the two globs below:
 * Vite needs glob patterns as literal strings, so the version cannot be a
 * variable here. `scripts/diagram.test.ts` checks these three agree with the
 * generator's `diagramVersion`.
 */
export * from "../../../../f13-diagram/v2/manifest.ts";

const svgs = import.meta.glob<string>("../../../../f13-diagram/v2/svg/*.svg", {
  query: "?raw",
  import: "default",
});

// The clinic's organ layers, composed from the atlas playground's data by `pnpm organs` (same
// frame as v2; each organ's name is in its group's `data-name`). Lazy like the v2 figures: only
// a page that draws one loads it.
const organSvgs = import.meta.glob<string>("./organs/*.svg", { query: "?raw", import: "default" });

const photos = import.meta.glob<string>("../../../../f13-diagram/v2/photo/*.webp", {
  query: "?url",
  import: "default",
  eager: true,
});

function fileName(path: string) {
  return path.slice(path.lastIndexOf("/") + 1);
}

const svgByFile = new Map(
  [...Object.entries(svgs), ...Object.entries(organSvgs)].map(([path, load]) => [
    fileName(path),
    load,
  ]),
);

const photoByFile = new Map(Object.entries(photos).map(([path, url]) => [fileName(path), url]));

/** The organ layers' ids (`organs`, `organs-back`): drawn on the frame itself, named by their figure. */
export const organLayerIds = Object.keys(organSvgs).map((path) =>
  fileName(path).replace(/\.svg$/, ""),
);

/** Loads a layer's SVG markup by layer id (`skeleton` reads svg/skeleton.svg, `organs` organs/organs.svg). */
export function layerSvg(id: string): Promise<string> {
  const load = svgByFile.get(`${id}.svg`);

  return load ? load() : Promise.reject(new Error(`no figure for ${id}`));
}

/** The URL of a photo layer's WebP, by its file name in the manifest (`layer.photo`). */
export function layerPhoto(file: string): string | undefined {
  return photoByFile.get(file);
}
