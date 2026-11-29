# Body diagram, v2 (BodyParts3D, drawn by F13)

The body pictures the app shows since v2: the skeleton, the surface muscles and the body surface,
each from the front and from behind. Unlike v1 (F13's textbook figures), they are **traced from a 3D
anatomy dataset**: BodyParts3D renders, drawn tile by tile by F13 Espresso and checked against the
dataset. Licence and credit: `NOTICE.md`.

| Layer id        | View  | What                                  | Parts | Tiles checked |   File |
| --------------- | ----- | ------------------------------------- | ----: | ------------: | -----: |
| `skeleton`      | front | bones and cartilages                  |   223 |       36 / 38 | 147 KB |
| `muscles`       | front | surface muscles, **partly unchecked** |   157 |       12 / 28 | 120 KB |
| `body-front`    | front | 30 surface regions (where, not what)  |    30 |         1 / 1 |  21 KB |
| `skeleton-back` | back  | bones and cartilages                  |   200 |       29 / 34 | 137 KB |
| `muscles-back`  | back  | surface muscles, **mostly unchecked** |   120 |        3 / 24 | 122 KB |
| `body-back`     | back  | 30 surface regions                    |    30 |         1 / 1 |  22 KB |

(Sizes in bytes / 1000, from `import.json`.) The v1 system layers (organs, vessels, nerves, …) are
not in v2: they are drawn on v1's pose, whose arms sit 12 to 29 units away from this one.

## Frame and pins

- **The frame is v1's**: `left -101.2`, `right 101.2`, `top 0`, `bottom 481.2`. BodyParts3D's pose
  was scaled into it (crown at y 0, soles at y 481.2, 0.279853 units per mm). Every layer is at
  scale 1 and has the frame as its viewBox.
- **Only `start` changed** in `frame.json`: it is now `(16, 58.2)`, a point where the front and the
  back body outlines cross on the side of the neck, and every layer's `<g data-part="body">`
  outline starts there, so the generator's registration check still runs (and is not vacuous:
  `start.x` is not 0).
- **Pins do not move**: a pin is `{ view, x, y }` from 0 to 1 on that box, so v1 pins land at the
  same frame point in v2. What lies under them changed: the new pose holds the arms closer and
  higher. Measured on 15 landmarks (outside this repo): legs, trunk and crown are within 1.6 to 3.4
  units (the femoral heads 17 units), the arms 12 to 29 units (shoulder 12, elbow 20, wrist 27,
  fingertips 29). An old wrist pin lands on the new forearm. No stored pin is rewritten; the
  demo seed was moved by hand (see the app's `apps/server/src/db/seed.ts`).
- Ids: bones and muscles use the dataset's names in kebab-case with the patient's side spelled
  out (`right-patella`, `left-long-head-of-biceps-femoris`), the same id in every layer and view.
  Surface regions use one id per place in both views (`right-knee`; from behind
  `right-upper-back`, `right-lower-back`, `right-buttock` where the front has chest, abdomen and
  pelvis). Part names (`data-label`) are the dataset's English names; there are no German part names.

## Checked

A tile is **checked** when every structure of the dataset in it is drawn by outlines that overlap
it at IoU ≥ 0.5, whose outline lies within 3 frame units of the dataset's (p95) and whose centroid
lies within 2 units ("passed"), or when that holds for every structure covering at least 0.5 % of
the tile and at least 80 % of them ("passed except slivers"). A structure that overlaps but is out
of place is not named (it stays as an unnamed `data-role="unmatched"` drawing).

Every tile keeps its state in the SVG: `<g data-tile="…" data-checked="true|false">`. An
unchecked tile also has a dashed frame in `<g data-role="unchecked">` (shown on `/dev/atlas`; the
pin screen leaves it out) and is listed in its layer's `note` with matched / total structures. The
named structures inside an unchecked tile are each in place; the tile misses some others.

## Import, and re-import when the atlas improves

These SVGs are **hand-fixed** for the generator: `pnpm diagram` never asks F13 for them. They come
from a stitched atlas folder (format `f13-atlas/0.1`: `manifest.json` plus one stitched SVG per
system and view, built outside this repo). To rebuild from a newer atlas:

```bash
cp -r <atlas folder> <a frozen copy>            # the importer only reads; freeze it first
pnpm diagram:import <the frozen copy> --version v2   # optional: --tolerance 0.08
pnpm diagram --offline --version v2              # writes manifest.ts
pnpm test && pnpm check
```

The importer applies each tile's matrix to every point (curves stay exact), thins runs of straight
segments with Douglas-Peucker at **0.08 frame units** (the atlas densified cut bones to 0.2-unit
steps: skeleton front 31,599 → 7,543 segments, back 28,583 → 6,886), writes relative coordinates on
a 0.1-unit grid (each point rounded on its absolute position, so nothing drifts), recolours each
system, writes hidden `data-label` names at each part's middle, and refuses a layer that fails the
generator's frame check. `import.json` records the atlas manifest's SHA-256, the tolerance and,
per layer, bytes, tiles, checked tiles and segments. At the pin screen's largest zoom (6×, about
10 px per unit on a phone) 0.08 units is under a pixel. Then add a row to `log.md`.

## Switch back to v1

`scripts/diagram/lib.ts`: `export const diagramVersion = "v1";`, and in
`apps/web/src/atlas/manifest.ts` replace `v2` with `v1` in the three paths. `pnpm test` checks they
agree. v1's layer ids `skeleton`, `muscles` and `muscles-back` exist in both versions.
