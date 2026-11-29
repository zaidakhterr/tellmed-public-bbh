# Atlas pipeline (as run)

These are the scripts that made the atlas in `../playground/public/atlas/`. They are committed so
that the claim "every drawing is checked by a script" can be read and checked here. **They are
research scripts as they were run**, not a polished tool:

- They were written step by step over several passes. Each one reads and writes folders of one
  working layout: `$ATLAS_WORK/data`, `build2`, `muscles`, `organs`, `f13/atlas2`. The working
  folder is not in the repository; set `ATLAS_WORK` to your own.
- There is no single command that rebuilds the atlas from nothing. The order is below.
- Several helpers exist in more than one folder (`measure*.py`, `render.py`, `rescore.py`,
  `produce.py`): each pass took its own copy so it never changed the one an earlier pass used.
- They are outside the repo's lint (`biome.json` and `.oxlintrc.json` skip `as-run/`), and
  nothing in the app imports them. `f13-request.ts` and `download-bodyparts3d.sh` are new for the
  repository; `f13-request.ts` is linted and type-checked with the rest.

Python 3.11+ with `numpy`, `scipy`, `opencv-python`, `trimesh`, `shapely`, `open3d`,
`pillow` and `scikit-image`; Node 24; Google Chrome for rendering SVG to PNG. Rendering whole-body
meshes needs several GB of memory.

## Source data

BodyParts3D 4.0, the 3D anatomy atlas by The Database Center for Life Science:
**BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0
International** (https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html).
`download-bodyparts3d.sh` fetches the OBJ archives and the part lists (about 2 GB unpacked) into
`$ATLAS_WORK/data/dl/bp3d`. Not committed.

## Steps

| Step                  | Folder                                                                                                                                         | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. References         | `as-run/1-references/`                                                                                                                         | `index.py` indexes the meshes (FMA id, name, bounds); `render.py`, `ortho.py`, `physio.py` render orthographic front and back views of chosen structures to PNG, plus a sidecar JSON (each structure's id, name, pixel area, anchor) and a ground-truth SVG. `framefit.py` places the body on the app's frame (x −101.2 to 101.2, y 0 to 481.2). `check.py` asserts sizes, sides and mirroring. `run_all.sh` runs the step.                          |
| 2. F13 request        | `f13-request.ts`                                                                                                                               | Sends one reference picture with a few words to F13 Espresso and saves the SVG it draws. Called by each pass's `produce.py`. Key and endpoint come from the root `.env` through `@tellmed/partners`; nothing else describes the service.                                                                                                                                                                                                             |
| 3. Fit, naming, check | `as-run/2-skeleton/produce.py`, `measure3.py`, `rescore.py` (same in `3-muscles/`, `4-organs/`)                                                | Fits the drawing to the reference (uniform scale and offset, by edge matching, `measure2.py`), rasterises both on one grid, and names each drawn shape after the reference structure it overlaps most. A structure counts as **matched** only if IoU ≥ 0.5, **its drawn outline lies within 3 frame units of the reference outline** (p95 of nearest-point distances) and **its centre within 2 units**. Anything else stays unnamed (drawn dashed). |
| 4. Figure state       | `rescore.py`, `tables.py`                                                                                                                      | A figure is `passed` when every structure in it matched, `passed except slivers` when only structures under 0.5 % of the figure failed, else `unchecked` (shown dashed with a badge in the viewer).                                                                                                                                                                                                                                                  |
| 5. Tiling             | `2-skeleton/tiles.py`, `jtiles.py`, `split.py`, `stitch2.py`; `3-muscles/plan.py`, `rtiles.py`, `assemble.py`; `4-organs/plan.py`, `stitch.py` | The body is cut into tiles small enough for F13 to draw in detail; touching structures go into separate sets so neighbours can't merge; tiles are stitched into one figure per view, keeping per structure the best checked drawing.                                                                                                                                                                                                                 |
| 6. Merge              | `as-run/5-merge/merge.py`                                                                                                                      | Merges the skeleton, muscles and organs passes into one atlas folder; `sternum.py` re-scores one patch, `overlaps.py` reviews overlapping muscle pairs.                                                                                                                                                                                                                                                                                              |
| 7. Viewer data        | `as-run/6-viewer-data/build-atlas.ts`                                                                                                          | Builds `../playground/public/atlas/` (manifest and cleaned SVGs) from the merged atlas (`F13_ATLAS`), with the structure tree in `tree.ts`. It also expects the viewer's earlier inputs (`src-svg/`, `atlas-src/`) next to it, which are not committed.                                                                                                                                                                                              |

## The requests

`requests/` holds the log of every F13 request behind the atlas, as the passes wrote it: one JSON
line per attempt with the time (UTC), the words sent, the reference picture's name (the pictures
are in the working folder, not here), the status, the seconds and the size of the answer, and
what the pass counted in it. Each file's first line is the `GET /models` check that opened the
pass. Two requests of the first pass used a render of another dataset as a trial
(`b-zanatomy-knee-*`); nothing of them is in the atlas.

| File                 | Pass                                             | Requests | Answered |
| -------------------- | ------------------------------------------------ | -------: | -------: |
| `1-explore.jsonl`    | Outline, knee and hand trials                    |       50 |       48 |
| `2-first-pass.jsonl` | Skeleton and muscles by region                   |      198 |      193 |
| `3-skeleton.jsonl`   | Skeleton in smaller tiles (`as-run/2-skeleton/`) |       66 |       65 |
| `4-muscles.jsonl`    | Muscles in separated sets (`as-run/3-muscles/`)  |      303 |      277 |
| `5-organs.jsonl`     | Organs and vessels (`as-run/4-organs/`)          |      253 |      233 |

870 requests on 28 and 29 Nov 2026, 816 answered with a drawing (13.4 s on average), 52 with a
502 and 2 with a 429.

## What was measured

Counted on the merged atlas. "Drawn and checked" means the structure matched by the rule in step
3; the denominator is the structures visible in that view.

| System, view    | Drawn and checked / visible | Figures: passed / except slivers / unchecked   |
| --------------- | --------------------------: | ---------------------------------------------- |
| Skeleton, front |                   223 / 232 | 33 / 3 / 2                                     |
| Skeleton, back  |                   200 / 217 | 22 / 7 / 5                                     |
| Muscles, front  |                   178 / 213 | 64 / 2 / 26                                    |
| Muscles, back   |                   157 / 168 | 51 / 1 / 12                                    |
| Organs, front   |                   141 / 160 | 8 / 5 / 9                                      |
| Organs, back    |                   108 / 149 | 6 / 9 / 3                                      |
| Vessels, front  |                   473 / 626 | 10 / 9 / 94 (hidden unless `?systems=vessels`) |

Nerves, lymphatics and lung tissue are not in the source data, so they are not drawn. The 11
muscle pairs that overlap by more than half were reviewed and kept; the 89 smaller overlaps
(10 to 50 %) were not reviewed. "Checked" means checked against the 3D atlas by this rule only;
no clinician has reviewed the drawings.

## What you cannot reproduce from the repository alone

- **The F13 key.** Step 2 needs `ESPRESSO_API_KEY` (and the endpoint, as the partners package
  reads it) in `.env`.
- **The same drawings.** F13 does not draw the same picture twice, so a re-run gives other
  drawings and slightly different counts; the check decides again which are named.
- **The working folder.** The request logs are in `requests/`; the references, raw answers,
  scores and intermediate figures (several GB) were not committed, and the frozen copies of the
  renderer that later passes used are not here.
- **Choices made by hand** between passes: which tiles to redraw, which depth peels to keep
  (`KEEP_LAYERS` in `merge.py`), which liver segments not to label.
