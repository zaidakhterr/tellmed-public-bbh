# What the app needs from the body diagram (v2)

`../v1/SPEC.md` still holds the requirements and the file rules (sections 1, 3, 4, 5). This file
says only where v2 stands against them.

- **Frame (section 1):** the same box. `start` moved to a point on both v2 outlines (README.md).
- **Body surface (2.1):** `body-front` and `body-back`, 30 regions each (cut by script at bone
  landmarks, drawn by F13, all 30 in place in both views). They cover the body except thin seams,
  about a frame unit wide, between neighbouring regions (down the midline, for one): a tap exactly
  there falls in no region. Ids differ from the
  list in v1's 2.1: per side `shoulder`, `upper-arm`, `elbow`, `forearm`, `wrist`, `hand`, `chest`,
  `abdomen`, `pelvis`, `thigh`, `knee`, `leg`, `ankle`, `foot`, plus `head` and `neck`; from behind
  `upper-back`, `lower-back`, `buttock` in place of chest, abdomen and pelvis. No face, groin or heel
  region; front and back share an id where they mean the same limb segment.
- **System layers (2.2):** skeleton and surface muscles only, front and back. No organs, vessels,
  nerves, digestive, respiratory, lymphatic, urinary or endocrine layer, and no photo layers.
- **Regional figures (2.3):** none; the skeleton is detailed enough to zoom into joints.
- **Rules (section 3):** 1 to 4 and 6 hold. 5: every named part has a `data-label` with real text
  (hidden; the app draws no labels on the body). 7: every SVG is under 150 KB (largest 147 KB).
  8: colours are fixed and readable on white. 9: part names are English only (the dataset has no
  German names); layer names are in both languages.
