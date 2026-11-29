# Body atlas

A developer page that shows the saved F13 body figures: several layers stacked on one body
outline, or one figure at a time with its labels. Picking a part from the list under the picture
highlights it and zooms the picture to it. It is the material the patient's body-pin picture is
built from.

## Sub-features

- `stack` the default stack (outline, skeleton; v2 has no organs or vessels) renders.
- `layer-toggle` a layer chip adds or removes its layer (`aria-pressed` follows).
- `part-focus` a part button lights that part (`.lit`) and zooms the stack.
- `single` "One at a time" shows one labelled figure.
- `old-address` `/?atlas` opens the same page.

## How to get to it (user POV)

- Open `/dev/atlas` (or `/?atlas`). No link leads there; it is a dev page, no sign-in.

## Driving it with verify.ts

Preconditions:

- A ready run. The atlas reads static SVG files bundled by Vite; no database, no partner.

- **Stack.** `ctx.go("/dev/atlas")`; heading "Body atlas"; `.atlas-stack [data-layer="skeleton"]
  svg` appears. The `data-layer` values are recorded and include `outline` and `skeleton`. Shot
  `stack-default`.
- **Toggle a layer.** Click the chip `button[aria-pressed]` with text "Muscles"; the
  `.atlas-stack [data-layer="muscles"] svg` appears or goes, matching the new `aria-pressed`.
  Shot `stack-muscles-toggled`.
- **Focus a part.** Click the "Right patella" part button (v2 ids name the side); an element
  with `.lit` and `data-part="right-patella"` appears and the stack's transform is no longer `scale(1)`. Shot
  `patella-focused`.
- **One at a time.** Click "One at a time"; a figure with `[data-part]` groups renders. Shot
  `single-skeleton`.
- **Old address.** `ctx.go("/?atlas")`; heading "Body atlas".

## Gotchas

- The atlas page's own labels are English only (not in the strings files).
- Picking a part scrolls the picture into view, so the focus screenshot starts at the picture.
- The figure files live in `f13-diagram/v1/` and reach the page through `atlas/manifest.ts`. The
  drive uses only on-screen handles (`data-layer`, `data-part`, `.lit`), so a redrawn figure does
  not change it.
- Never regenerate a figure from a drive: F13 is rate-limited and its key expires. Nerves and
  vessels are loose; don't assert anatomy beyond the named parts.
