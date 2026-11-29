# F13 body diagram, v1

The body pictures TellMed shows: a patient taps one to say where it hurts, and a doctor sees the
pins on it. They are SVGs drawn by **F13 Espresso** (an API that turns words into one SVG) and
saved here as files, so the app never draws a body at run time.

This folder is the diagram's only home, and it has **one owner: whoever works from this folder**.
The app's own agents don't change the diagrams; they only read `manifest.ts` and the files it
names. You don't need to know the app to work here.

| Skeleton (one layer)                    | Layers stacked                                                       | Muscles, back                                   |
| --------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------- |
| ![Skeleton layer](preview/skeleton.png) | ![Ten front layers stacked on one frame](preview/layers-stacked.png) | ![Back muscles layer](preview/muscles-back.png) |

## What is here

| Path                | What                                                                                                  |
| ------------------- | ----------------------------------------------------------------------------------------------------- |
| `SPEC.md`           | What the app needs, as checkable requirements, and **the work list** (sections 2 and 6). Start there. |
| `prompts/<id>.json` | One file per diagram: the exact words sent to F13 and its settings.                                   |
| `frame.json`        | The shared body frame every layer is fitted to (SPEC section 1).                                      |
| `svg/<id>.svg`      | The 13 whole-body layers, exactly as F13 returned them.                                               |
| `photo/<id>.webp`   | The photos under the two photo layers.                                                                |
| `figures/<id>.svg`  | Regional detail figures. None yet.                                                                    |
| `manifest.ts`       | What the app reads. Written by the generator; never edit it by hand.                                  |
| `log.md`            | Every attempt so far: request, engine, time, named parts, kept or dropped and why.                    |
| `preview/`          | The three pictures above, from `/dev/atlas`.                                                          |
| `exploration/`      | What was tried before v1: raw F13 answers, contact sheets, the old probe scripts.                     |

v1 is a school-level diagram: good enough for a demo, weak as anatomy. SPEC.md section 6 lists
what is wrong, one checkable line each.

## Start

You need Node 24 or later, pnpm (the repo pins pnpm 11.21; `corepack pnpm` works without a global
install), Chrome if you want screenshots, and ImageMagick (`magick`) only to redraw the two photo
layers.

```bash
git clone <this repo> && cd tellmed
pnpm install
cp .env.example .env    # then put your own ESPRESSO_API_KEY in it
```

**The F13 key.** Your key is your own: ask the TellMed team for the page that issues F13 Espresso
keys (it is not written down in this repo) and request one with your email. A key works for **48
hours**; when it stops (a 401), get a new one on the same page with the same email. Never commit
`.env`. The full API is in `docs/f13-espresso-api.md`.

**F13's limits.**

- At most **2 requests a second** per email address (all keys for one email count together). The
  generator spaces its requests; a 429 means wait a second and send again.
- **Two engines.** The _fast_ engine (0.2 to 1.5 s) answers standard textbook figures asked for by
  their usual short name ("the respiratory system", "the human eye, labelled"). Its SVGs carry a
  `<title>`, a `<desc>`, real `<text>` labels and `data-part` / `data-label` groups, and every
  whole-body figure sits on one body template. The _slow_ engine (9 to 40 s) answers everything
  else: a free drawing, usually with no named parts and not on the template. If a request takes
  more than about 3 s, it went to the slow engine; try the usual textbook name instead.
- F13 remembers nothing between requests, maps synonyms to the same figure ("the circulatory
  system" and "the major veins of the human body" return the same file) and answers a repeated
  request with the same SVG, byte for byte.

## Iterate

1. **Pick an item** from SPEC.md section 2 or 6.
2. **Edit or add a prompt** in `prompts/`. A layer:

   ```json
   {
     "id": "circulatory",
     "kind": "layer",
     "order": 4,
     "name": "Blood vessels",
     "nameDe": "Blutgefäße",
     "request": "the circulatory system",
     "options": { "photo": false, "labels": false, "language": "en" },
     "view": "front",
     "stack": true,
     "context": ["lung", "liver", "kidney", "intestines"],
     "profile": [],
     "handFixed": false,
     "note": "Main arteries and veins from the head to mid-thigh; no vessels below the thigh."
   }
   ```

   `request` is the exact text sent; an optional `"reference"` names a picture to send with it
   (see "A second way" below). `options` go to F13 as they are (`labels` and `language` only
   change drawings, not diagrams; `photo` also returns a photo). `context` names pale landmark
   parts and `profile` parts drawn side-on; both are hidden when layers are stacked. A regional
   figure uses `"kind": "figure"` and `"regions": ["knee"]` instead of `view`, `stack`,
   `context` and `profile`. The file name must be `<id>.json`.
3. **Check what will happen, without calling F13:** `pnpm diagram --dry-run <id>` prints the
   request and the files it would write.
4. **Draw it:** `pnpm diagram <id>` (several ids are fine; no id redraws everything not
   hand-fixed). It writes `svg/<id>.svg` (or `figures/<id>.svg`), the photo if any, and rebuilds
   `manifest.ts`. A layer whose body outline does not fit the frame stops the run before anything
   is written; the error says why.
5. **Look at it in the app:** `pnpm dev:web` (the web app alone; it needs no database), then open `http://localhost:5173/dev/atlas` (Vite's
   port is `WEB_PORT` in `.env`). "Layers" stacks the front layers on the frame; "One at a time"
   shows one layer as drawn, with its named parts as buttons that light and zoom to the part. Check
   a phone width too (390 px). A regional figure shows nowhere yet; open its SVG in a browser.
6. **Compare against SPEC.md**: the rules in section 3 (run `pnpm test`, which checks the
   file-level rules and that the manifest matches the prompts and SVGs), the item's own lines in
   sections 2 and 6. Tick a section 6 line only when it is true for every layer.
7. **Record the attempt** in `log.md`: one row per request, with the date, the request and
   options, the engine (fast or slow, from the time), the time, the number of named parts, and
   kept or dropped with the reason. Dropped attempts matter as much as kept ones.

## A second way: draw from a reference image

Since 28 Nov 2026 F13 also takes **one picture of your own** with the words, and draws that
picture (`docs/f13-espresso-api.md`, "Reference image"). This may be the way to the missing
body-surface layer, but nobody has tried that yet.

- Put the picture in this folder (for example `references/body-front.png`) and name it in the
  prompt: `"reference": "references/body-front.png"`. The generator reads it and attaches it as a
  base64 data URL. `pnpm diagram --dry-run <id>` shows that it would attach the file and its size.
  It refuses a path outside the folder, a file over 5 MB, and anything that is not a PNG, JPEG or
  WebP.
- One picture per request, PNG, JPEG or WebP, at most 5 MB. A link is not fetched.
- **A request with a reference image is always a drawing of that picture**, never a textbook
  diagram, whatever the words say. So it skips the fast textbook path: no `data-part` groups
  unless you set `"labels": true` (and `"language"`) in `options`, which name the parts the way
  drawings do. `"photo": true` works too.
- **Experiment with `"kind": "figure"`**, not `"layer"`. A layer must pass the frame check before
  anything is written, and a drawing from a reference image has no `data-part="body"` outline, so
  as a layer it would be rejected and thrown away unseen. A figure is saved as it comes back.
- To make a layer by hand (for example a body surface cut from the skeleton's outline), the SVG
  needs a `<g data-part="body">` whose outline starts at the frame's `start` point times the
  layer's scale (`-13.8, 66` at scale 1) and stays inside the frame; then mark it `handFixed`.
- Whether its output can be fitted to the body frame is **untested** (SPEC.md section 2.1, open
  question). The one probe so far is in `exploration/image-input/` and `log.md`.

## Hand-fix an SVG

F13 can't be asked for a small change, so some fixes are by hand (renaming an id to `left-knee`,
splitting a region, adding a label).

1. Edit `svg/<id>.svg` (or `figures/<id>.svg`) in any editor. Keep SPEC.md section 3's rules.
2. Set `"handFixed": true` in `prompts/<id>.json`. From then on `pnpm diagram` never requests or
   overwrites that file; it only reads it.
3. Run `pnpm diagram --offline` to rebuild `manifest.ts` from the saved SVGs without calling F13,
   then `pnpm test`.
4. Add a `log.md` row saying what you changed by hand.

## Start v2

When a change would break v1 (a new frame, renamed ids), make a new version instead:

1. Copy the folder: `cp -r f13-diagram/v1 f13-diagram/v2` (leave `exploration/` behind if you like).
2. Work on it with `pnpm diagram --version v2 …`.
3. When it is ready for the app, change `diagramVersion` in `scripts/diagram/lib.ts` to `"v2"` and
   replace `v1` with `v2` in the three paths in `apps/web/src/atlas/manifest.ts` (Vite needs them
   as literal strings). `pnpm test` fails until the two agree.
4. Say in v2's README how v1 pins map onto v2 if the frame changed (SPEC.md section 1).

## Send the change back

Work on a branch and open a pull request against `main` that touches **only `f13-diagram/`**
(plus the two version lines above when switching versions). Before opening it, run:

```bash
pnpm check && pnpm typecheck && pnpm test && pnpm build
```

In the PR, list the SPEC.md lines you closed and name any screenshots. The repo will be public: no
keys, no personal names, emails or home paths in files or commit messages.

## What has not been tried

`pnpm diagram` was rewritten from the earlier `scripts/atlas.ts` to read the prompt files. Its
`--dry-run` and `--offline` modes were checked (the offline rebuild matches the old manifest field
for field), but **the live mode has not been run since the rewrite**: the first real
`pnpm diagram <id>` is its first test. Expect `pnpm diagram skeleton` to rewrite
`svg/skeleton.svg` byte for byte, because F13 answers a repeated request with the same SVG.
