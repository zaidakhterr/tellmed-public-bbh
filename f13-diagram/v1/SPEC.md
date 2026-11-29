# What the app needs from the body diagram (v1)

TellMed lets a patient show where it hurts by tapping a body picture on their phone, and shows the
doctor those pins on the same picture. Every requirement below can be checked by a stranger. Each
item of work is marked **Not started**, **Partly there** or **Done (v1)**.

Terms: a **layer** is a whole-body figure on the shared body template (`svg/`). A **figure** is a
regional detail picture such as a knee (`figures/`). The **manifest** is `manifest.ts`, which the
app reads. **F13** is F13 Espresso, the service that draws the SVGs.

## 1. The body frame

All layers share one coordinate system, the **frame**: the skeleton layer's body outline.

- It is declared in `frame.json`: `left -101.2`, `right 101.2`, `top 0`, `bottom 481.2`, in the
  skeleton SVG's own units, plus `start` (`x -13.8, y 66`), the first point of the skeleton's body
  outline (`<g data-part="body">`).
- F13's fast engine draws every whole-body diagram on one template, scaled about the top of the
  head (0, 0). A layer's `scale` in the manifest is its first outline point's `y` divided by 66.
  A point `(x, y)` in a layer's SVG lands at `(x / scale, y / scale)` in the frame.
- The generator refuses a layer whose outline does not start on the template or has any point more
  than 3 units outside the frame.
- The manifest exports the frame as `atlasFrame = [x, y, width, height]` = `[-101.2, 0, 202.4,
  481.2]`.

**Pins (required; the pin screen is being built now, so this is the contract, not existing
code).** A pin is stored as `{ view: "front" | "back", x, y }` with `x` and `y` from 0 to 1:

```text
x = (frameX - atlasFrame[0]) / atlasFrame[2]
y = (frameY - atlasFrame[1]) / atlasFrame[3]
```

`x` runs left to right as the picture is drawn, `y` top (crown of the head) to bottom (soles).
On the front view the patient's right side is on the viewer's left; on the back view the
patient's left side is on the viewer's left. Region ids always name the patient's own side.

**Rule for any redraw:** keep this frame, or declare a new one in `frame.json` of a new version
folder and say in its README how old pins map onto it. Pins saved by patients must not move.

## 2. Diagrams required, in priority order

### 2.1 Body surface, front and back: **Not started** (highest priority)

The picture a patient taps. It does not exist yet. **Today the patient view has only the system
layers**: the pin screen is expected to show the skeleton layer's body outline (front) and the
back-muscles layer (back) and to name a pin by the nearest `data-part` of whatever layer is shown,
which gives bone or muscle names ("femur", "gluteals"), not places a patient would name.

Requirements:

- Two SVGs, `body-front` and `body-back`, on the frame of section 1 (they pass the generator's
  registration check, or ship their own `frame.json` with the mapping).
- A plain, neutral body: no organs, bones or muscles drawn; works for any sex and age.
- One closed `data-part` shape per region, regions tiling the body surface without gaps, so a tap
  anywhere on the body falls in exactly one region.
- Region ids (patient's side), at least:
  - front: `head`, `face`, `neck`, `left-shoulder`, `right-shoulder`, `chest`, `upper-abdomen`,
    `lower-abdomen`, `groin`, `left-hip`, `right-hip`, and on each side (`left-…`, `right-…`):
    `upper-arm`, `elbow`, `forearm`, `wrist`, `hand`, `thigh`, `knee`, `shin`, `ankle`, `foot`;
  - back: `head`, `neck`, `upper-back`, `lower-back`, `left-buttock`, `right-buttock`, and on each
    side: `shoulder`, `upper-arm`, `elbow`, `forearm`, `wrist`, `hand`, `thigh`, `knee` (back of
    the knee), `calf`, `ankle`, `heel`.
- A region id means the same place in both views where it exists in both (`neck`, `left-elbow`).

What exists to start from (all in `exploration/`, none fits the frame):

- `raw/the-human-body-labelled.svg`: fast engine, 0.4 s, named parts `head`, `neck`, `shoulder`,
  `arm`, `hand`, `leg`, `knee`, `foot`; a drawing of a child in a T-shirt, not on the template.
- `raw/outline-of-the-human-body.svg`: fast, unnamed, not on the template.
- `raw/the-human-body-from-the-front.svg` and `-back.svg`: slow engine (18 s and 38 s), unnamed.
- `exploration/image-input/image-input-probe.svg`: the one reference-image probe (below).
- A likely route: take the skeleton layer's `<g data-part="body">` outline (already on the frame)
  and split it into regions by hand or by script, then mark the result hand-fixed.

**Open question: can a reference image give the body surface on the frame?** F13 now draws from one
picture of your own (see README.md, "A second way"). Such a request is always a _drawing_, never a
textbook diagram, so it does not come back on the body template and carries no `data-part` groups
unless `labels: true` is set. Whether its output can be fitted to the frame has not been tested.
The one probe so far sent a 390-px-wide screenshot of the atlas page with "the outline of the human
body, front view, as in this picture" and no `labels`. It came back in 7.1 s: a 23 KB SVG with
viewBox `0 0 480 1024`, 50 paths with comment names such as "pelvic vein", no `<title>` and no
`data-part` groups. It was not reviewed further. First experiments to try:

1. Render the skeleton layer's body outline alone, at the frame's aspect ratio on a plain white
   background, and send it with "a plain human body outline, front view, regions labelled" and
   `labels: true`; check whether the outline comes back where the reference put it (a fixed
   scale and offset would be enough to map it onto the frame).
2. The same for the back, from the muscles-back layer's outline.
3. Send an existing layer (organs, skeleton) and compare the drawing's outline with the layer's,
   to learn how faithfully F13 keeps the picture's geometry.
4. If the geometry holds, ask with `labels: true` and `language: "de"` for German region names.

### 2.2 System layers a doctor may switch on: **Done (v1)**, weaknesses in section 6

13 layers in `svg/`: skeleton, muscles (front), organs, blood vessels, nerves, digestive,
respiratory, lymphatic, urinary, endocrine (male), muscles (back), and two photo variants
(skeleton, muscles). 10 of them stack on the front frame; muscles-back is a back view on the same
frame, shown alone; the photo variants are shown alone.

### 2.3 Regional detail figures: **Not started**

A second step after the patient pins a region: a textbook figure of that region with its parts
named, so a doctor can say which part. Save each under `figures/<id>.svg` with a prompt file of
`"kind": "figure"` and `regions` set (the region ids from 2.1 without side, such as `["knee"]`).
The generator already writes these into the manifest's `diagramFigures`; it holds none yet.

Wanted, roughly in order: knee joint, shoulder joint, hip joint, ankle and foot bones, hand and
wrist bones, elbow joint, spine, skull, chest (heart, lungs), abdomen (stomach, liver, intestines),
kidney, eye, ear, tooth, skin layers, brain, female and male reproductive system.

Already fetched once, not reviewed (in `exploration/`): `raw/the-human-brain-labelled.svg` (14
parts), `raw/the-human-eye-labelled.svg` (15), `raw/the-human-kidney-labelled.svg` (6),
`raw/the-male-reproductive-system.svg` (9), `espresso-body/b9.svg` "The knee joint from the
front" (11), `b7.svg` "Section through the skin" (14), `b12.svg` "The lungs and airways" (10).
`raw/the-bones-of-the-hand.svg` came back slow and unnamed.

## 3. Rules every SVG must meet

Checkable on the file. `pnpm test` (`scripts/diagram.test.ts`) checks the ones marked _(test)_.

1. Starts with `<svg xmlns="http://www.w3.org/2000/svg"` and has a `viewBox` _(test)_.
2. Has a non-empty `<title>` _(test)_ and a `<desc>` saying what it shows.
3. No `<script>`, no `on…=` handlers, no `<foreignObject>`, no `<image>`, no `href` other than a
   local `#id` _(test)_: no outside files and no embedded raster data. (Photo layers keep their
   photo as a separate WebP in `photo/`, which the app lays under the SVG.)
4. Every part a person might point at is a `<g data-part="<id>">`. Ids are lower case, kebab-case
   (`left-knee`, `small-intestine`), stable across versions, with left and right spelled out
   (`left-…`, `right-…`, the patient's side), and the **same id for the same part in every
   layer**.
5. Every named part has a label group `<g data-label="<same id>">` holding real `<text>`, unless the
   layer is meant to be unlabelled (the body surface may be).
6. Furniture uses F13's ids so the app can strip it: `data-part="body"` (the outline),
   `data-role="background"`, `data-role="title"`, `data-labels`.
7. Size: at most 150 KB per SVG (v1's largest is 84 KB).
8. Colour: the app redraws stacked layers in its own colours, but a layer shown alone is drawn as
   saved, on a white panel. Shapes must stay readable on white; if a version wants dark-mode
   drawings, it must use `currentColor` or no hard-coded background instead of `#ffffff`.
9. Names in English and German for every layer and every part. The layer's names live in its
   prompt file (`name`, `nameDe`) and are copied to the manifest. Part names: English comes from
   the SVG's labels; German part names have no home yet (see section 6).

## 4. The manifest the app reads

`manifest.ts` is written by `pnpm diagram`; never edit it by hand. The app imports it through
`apps/web/src/atlas/manifest.ts`, which re-exports everything and adds `layerSvg(id)` (loads
`svg/<id>.svg`) and `layerPhoto(file)` (the URL of `photo/<file>`).

| Export                            | Meaning                                                  |
| --------------------------------- | -------------------------------------------------------- |
| `atlasFrame`                      | `[x, y, width, height]` of the frame, from `frame.json`. |
| `atlasGeneratedAt`                | ISO time of the last run that drew something.            |
| `atlasLayers: AtlasLayer[]`       | One entry per layer prompt, in prompt `order`.           |
| `diagramFigures: DiagramFigure[]` | One entry per figure prompt. Empty in v1.                |

`AtlasLayer`, field by field:

| Field                  | From         | Meaning                                                                                                                                     |
| ---------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                   | prompt       | File name in `svg/` without `.svg`.                                                                                                         |
| `name`, `nameDe`       | prompt       | English and German name of the layer.                                                                                                       |
| `request`              | prompt       | The exact words sent to F13.                                                                                                                |
| `reference`            | prompt       | Path of the reference image sent with the words (in this folder), or `null`.                                                                |
| `photo`                | prompt       | `<id>.webp` in `photo/` when `options.photo` is true, else `null`.                                                                          |
| `view`                 | prompt       | `front` or `back`.                                                                                                                          |
| `stack`                | prompt       | Drawn in the stacked view.                                                                                                                  |
| `scale`                | SVG          | Size against the skeleton (section 1); `null` for photo layers.                                                                             |
| `viewBox`              | SVG          | The SVG's own viewBox as four numbers.                                                                                                      |
| `title`, `description` | SVG          | F13's `<title>` and `<desc>`.                                                                                                               |
| `parts`                | SVG + prompt | `{ id, name, context }` per `data-part` (furniture left out); `name` from the label text, `context` true for ids in the prompt's `context`. |
| `stackHides`           | prompt       | `context` plus `profile`: parts hidden when stacked.                                                                                        |
| `milliseconds`         | F13          | Time of the run that drew it, kept across runs.                                                                                             |
| `note`                 | prompt       | One honest line about the layer's limits; shown under it in `/dev/atlas`.                                                                   |

`DiagramFigure` has `id`, `name`, `nameDe`, `request`, `reference`, `regions`, `viewBox`, `title`,
`description`, `parts`, `milliseconds`, `note`, with the same meanings.

The app also holds two things about layers outside this folder: the stacking order and the colour
of each stacked layer (`stackOrder` and `tints` in `apps/web/src/atlas/Atlas.tsx`). A new layer
id needs an entry there to be stacked in its own colour.

## 5. The two screens

**Patient's pin screen, on a phone (390 × 844 CSS pixels).** The body fills the width of the
screen in a panel about 62 % of the screen high; front and back views; tap to drop a pin, pinch or
buttons to zoom, pins can be moved and removed. Needs: section 2.1 regions big enough to hit with a
finger at 1× zoom for the large regions (head, chest, thigh), and at 2× for small ones (wrist,
ankle). The patient sees region names in their language (English or German).

**Doctor's card.** Shows the patient's pins large on the same view, with the region under each pin
lit (the app lights a part by its `data-part` id and dims the rest; `Figure.tsx` zooms to it), the
region's name beside it, and optionally the regional figure. Needs: one `data-part` per region
whose bounding box is the region itself, so the zoom frames it.

## 6. Known shortcomings of v1 (the work list)

Each line is checkable. All are **Not started** unless marked.

- [ ] No body-surface layer, front or back (section 2.1).
- [ ] Untested: whether a reference-image drawing can be fitted to the frame (section 2.1, open
      question).
- [ ] No regional figures saved; `diagramFigures` is empty (section 2.3).
- [ ] No id spells out a side: `lung`, `kidneys`, `femur`, `biceps` are one part for both sides.
- [ ] Ids differ across layers for the same part: `kidney` (circulatory) vs `kidneys` (organs,
      urinary, endocrine); `lung` (circulatory, respiratory) vs `lungs` (organs); `intestines`
      (circulatory) vs `small-intestine` and `large-intestine` (organs, digestive); `vena-cava`
      (urinary) vs `superior-vena-cava` and `inferior-vena-cava` (circulatory); `renal-artery` vs
      `renal-arteries`, `renal-vein` vs `renal-veins`.
- [ ] Many parts have no label: circulatory has 28 parts (4 of them context) but only 7 label
      groups, so most vessels show their id, not a name. Lymphatic `vessels` and `nodes` are
      whole-body bundles, not single parts.
- [ ] Nerves are schematic: brain, spinal cord and three bundles (`arm-nerves`, `spinal-nerves`,
      `leg-nerves`); not reliable anatomy.
- [ ] Blood vessels and lymphatics stop at mid-thigh; nothing below the thigh.
- [ ] Organs are head and trunk only.
- [ ] Muscles are coarse: 6 named groups at the front (`abdominals`, `pectorals`, `trapezius`,
      `biceps`, `deltoid`, `quadriceps`), 7 at the back; the rest are one unnamed `other-muscles`.
- [ ] Skeleton has 21 named bones and no back view.
- [ ] Nothing is sex-specific except the endocrine layer, which is the male figure (testes, no
      ovaries); there is no female variant.
- [ ] The digestive and respiratory layers draw the head turned to profile; `mouth`,
      `salivary-glands`, `nasal-cavity`, `pharynx` are hidden when stacked.
- [ ] The two photo layers (`skeleton-photo`, `muscles-photo`) are generated photos on their own
      template; they do not line up with the frame and are not reference anatomy.
- [ ] No German part names. Proposed home: a `partNamesDe` map in each prompt file, copied to
      `parts[].nameDe` by the generator. The generator does not do this yet.
- [ ] Every SVG hard-codes a white background (`#ffffff`) and black ink; dark mode relies on the
      app's panel staying white.
- [x] **Done (v1):** every saved SVG passes the rules marked _(test)_ in section 3.
