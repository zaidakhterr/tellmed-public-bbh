# Body picture v2 (BodyParts3D)

The body pictures since diagram v2 (`f13-diagram/v2`): BodyParts3D renders drawn by F13, with the
dataset's part ids (`right-patella`). The patient's pin screen shows the skeleton first, the
clinic's appointment page names the structure under each mark from its position, and a credit
line for BodyParts3D (CC BY 4.0) sits under every body picture.

## Sub-features

- `credit` `[data-atlas-credit]` names BodyParts3D under the pin screen; no dashed frames there.
- `pin-part` a pin tapped on the right patella stores `part_id = right-patella`, layer `skeleton`.
- `pinch` two fingers spread on the knee zoom past 3x (`section[data-zoom]`).
- `under` the clinic's appointment page lists, per mark, the parts under it
  (`[data-under-marks="<layer>"]`, `[data-under-pin] [data-under-names]`).
- `dev-atlas` `/dev/atlas` stacks the v2 skeleton.

## Driving it

`node .claude/skills/verify-tellmed/verify.ts drive atlas-v2` (`--lang de` for German). Uses the
open intake (Sara Yilmaz) at `/dev/pins?intake=…`, and Lena Fischer's seeded appointment (pins on
the right knee) for the clinic. Each run adds one pin to the open intake.
