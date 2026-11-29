# Body pins

The body picture (front and back, muscles and skeleton) where the patient draws with a pen (the
default tool) or taps to drop a pin, and taps a pin to remove it. Undo takes back the last line on
that side, Clear empties the side. Pins save to `intake_pins` and lines to `intake_strokes` by
themselves; the clinic sees both read-only, zoomed on the marks, with the region named.

## Sub-features

- `pin-drop` a tap on the picture adds a pin and saves it (`data-pins-state="saved"`).
- `pin-row` an `intake_pins` row with view, x, y, the part id and layer.
- `stroke-draw` a drag with the pen saves a line (`data-stroke-count` grows, state `saved`) and
  drops no pin.
- `stroke-row` an `intake_strokes` row with the view and a few dozen [x, y] points (0 to 1).
- `pin-reload` the pins and lines come back after a reload.
- `pin-staff` staff of the clinic read the pins (200) and cannot change them (`PUT` 403).
- `marked-region` the read-only view opens zoomed (`data-zoom` above 1) and names the region
  (`data-marked-region`).

## How to get to it (user POV)

- In the intake, when the agent asks "Could you show me on the body picture…". Alone, for a
  signed-in patient: `/dev/pins?intake=<id>` (`&readOnly=1` for the clinic's view).

## Driving it with verify.ts

Preconditions: a ready run; the seed's open intake (`ctx.run.openIntakeId`, Sara Yilmaz).

- **Open.** `ctx.signInPatient("Sara Yilmaz")`, `/dev/pins?intake=<id>`. Shot `empty`.
- **Tap.** Tap the front of the knee; `data-pin-count` grows by one and the state is `saved`. Shot
  `pinned`. One more `intake_pins` row.
- **Draw.** `data-tool` is `draw`; `page.mouse` drags a circle round the right knee (frame
  points turned into page pixels through `svg[data-stage]`); `data-stroke-count` grows by one, the
  state is `saved`, the pin count is unchanged. Shot `drawn`. One more `intake_strokes` row.
- **Reload.** Same pin and stroke counts after a reload, a `path[data-stroke]` drawn. Shot
  `reloaded`.
- **Staff.** Clear cookies, `ctx.signInStaff()`; `GET /api/pins/<id>` 200, `PUT` 403; the
  read-only page shows the pin and the line, zoomed, with `data-marked-region`. Shot `read-only`.

## Gotchas

- Each run adds a pin and a line to Sara's intake; the drive compares with the counts it found,
  and taps a new spot per run (a tap on an earlier pin would remove it), so it repeats.
- Playwright's touchscreen only taps, so the line is drawn with the mouse; pointer events are
  the same code path.
- The in-intake sheet is driven by [intake](./intake.md) and [journey](./journey.md); the zoom
  on the named place and "Whole body" by [body-focus](./body-focus.md).
- Not driven: Undo, Clear, the back view, the muscles/skeleton switch, the Pin tool button, the
  zoom buttons and two-finger zoom. They exist (`BodyPins.tsx`); check them by hand on
  `/dev/pins?intake=<id>` after changing them.
