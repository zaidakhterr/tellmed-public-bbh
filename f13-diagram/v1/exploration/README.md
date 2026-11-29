# Exploration before v1

What was tried on 28 Nov 2026 while finding the v1 layers, in an earlier prototype of the app.
It is a record: the scripts are **not wired into `pnpm`**, are not linted or type-checked, and
were written for a Mac (they point at `/Applications/Google Chrome.app` and at a dev server on
port 5174 that no longer exists). Read them for the method; use `pnpm diagram` to draw.

`log.md` one folder up holds the same findings as a table with a reason per request.

## Files

| File | What |
| ---- | ---- |
| `log.tsv` | One row per request: slug, request, HTTP status, seconds, part count, an always-empty column, the `data-part` ids. 51 rows. |
| `r1.json`, `r2.json`, `r3.json` | The three request lists fed to `probe.mjs`, in order. A plain string is a request; an object adds `photo` or `labels`. |
| `raw/<slug>.svg` | F13's answer for each row of `log.tsv`, as returned. The photo PNGs of the four photo requests were left out (about 4 MB). |
| `espresso-body/b1.svg` … `b12.svg` | An earlier body probe. Its requests were not recorded; the titles say what came back (a body from the front, the skeleton, organs, muscles, the skin in section, the knee joint, the lungs and airways, …). |
| `espresso-timings.json` | Timings of 12 general requests (drawings, diagrams, charts, maps) from the first API probe. |
| `sheet1.png` … `sheet4.png` | Contact sheets of the raw answers, rendered at full size. `sheet1.png` shows skeleton, muscles front and back, organs, nerves, circulatory and digestive. |
| `atlas-sheet.png` | Three phone screenshots of the earlier atlas screen: layers stacked, all layers on, and one layer lit with the rest faded. |
| `ov1.png`, `ov2.png`, `ov12.png` | Overlays made by `overlay.mjs`: layers drawn in the shared frame on top of each other, to see whether they line up. |
| `redcheck.png`, `red-*.png` | Overlays made by `overlay-red.mjs`: one layer's body outline in red over the skeleton, to check each layer's fit to the frame. |
| `image-input/probe-input.png`, `image-input/image-input-probe.svg` | The one reference-image probe: the picture sent (a 390-px screenshot of the atlas page) and the SVG that came back. See `log.md`. |
| `photo-fit.png` | The skeleton photo laid at 55 % over the skeleton layer (`photo-fit.mjs`): the photo does not line up. |

## Scripts

| Script | What it did |
| ------ | ----------- |
| `probe.mjs` | Sent each request of a list to F13, retried 429s, saved `raw/<slug>.svg` (and the photo) and appended a row to `log.tsv`. Usage line inside; it reads `ESPRESSO_API_KEY` from an env file. |
| `bodies.mjs` | Printed the `data-part="body"` outline group of each SVG, to compare outlines between layers. |
| `measure.mjs` | Rendered layers in headless Chrome and measured each part's box in frame coordinates (the start of the registration idea). |
| `render.mjs` | Rendered SVGs to PNGs and printed the body's bounding box. |
| `overlay.mjs`, `overlay-red.mjs` | Stacked several SVGs in the shared frame and saved a PNG. |
| `photo-fit.mjs` | Laid a photo layer over the skeleton layer. |
| `shots.mjs`, `each.mjs` | Phone screenshots of the earlier atlas screen. |

One home path in `probe.mjs`'s usage line was replaced with `<path to your .env>` before this
folder was committed. Nothing else was changed.
