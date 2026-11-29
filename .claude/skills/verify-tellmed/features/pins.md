# Body pins

The body picture (front and back, muscles and skeleton) where the patient taps to drop a pin and
taps a pin to remove it. Tapping is the only tool: no pen, no tool switch, no Undo. Clear empties
the side. A one-finger drag never drops a pin and never draws; on a zoomed picture it pans. Pins
save to `intake_pins` by themselves. A line in `intake_strokes` (from before the picture was
tap-only) is still shown, cleared with its side, and seen by the clinic. The clinic sees the marks
read-only, zoomed on them, with the region named.

## Sub-features

- `pin-drop` a tap on the picture adds a pin and saves it (`data-pins-state="saved"`).
- `pin-row` an `intake_pins` row with view, x, y, the part id and layer.
- `tap-only` no Draw, Pin or Undo button; Clear and the zoom buttons are there.
- `drag-nothing` a one-finger drag, at whole-body size and zoomed in, changes no count and no
  row in `intake_pins` or `intake_strokes`; zoomed in, it pans the picture.
- `old-line` a line the intake already has (put through the API) shows after a reload
  (`path[data-stroke]`).
- `pin-staff` staff reach an intake only through an appointment: an unbooked one answers 404;
  booked, staff of the clinic read the pins (200) and cannot change them (`PUT` 403); the
  read-only view lists the line under the marks (`[data-under-line]`).
- `marked-region` the read-only view opens zoomed (`data-zoom` above 1) and names the region
  (`data-marked-region`).
- `clear` Clear on the front empties its pins and lines (rows and picture).

## How to get to it (user POV)

- In the intake, when the agent asks "Could you show me on the body picture…". Alone, for a
  signed-in patient: `/dev/pins?intake=<id>` (`&readOnly=1` for the clinic's view).

## Driving it with verify.ts

Preconditions: a ready run; the seed's open intake (`ctx.run.openIntakeId`, Sara Yilmaz).

- **Open.** `ctx.signInPatient("Sara Yilmaz")`, `/dev/pins?intake=<id>`. Shot `empty`.
- **Tap.** Tap the front of the knee; `data-pin-count` grows by one and the state is `saved`. Shot
  `pinned`. One more `intake_pins` row.
- **Tap only.** No button named Draw, Pin or Undo (either language); Clear and Zoom in present;
  no `data-tool` on the section.
- **Drag.** "Whole body" if zoomed, then one finger (CDP touch events) dragged across the
  picture: pin and stroke counts and both tables' rows unchanged, the page not scrolled. Then Zoom
  in and drag again: the picture's transform moved, nothing stored. Shot `dragged`.
- **Old line.** A circle round the right knee is added through `PUT /api/pins` (the editor can't
  draw); after a reload the counts match and a `path[data-stroke]` is drawn. Shot `reloaded`.
- **Staff.** Clear cookies, `ctx.signInStaff()`; a fresh intake of Sara's with no appointment
  answers 404 (and is deleted again). The open intake gets an appointment 45 days out for the
  step (removed in `finally`): `GET /api/pins/<id>` 200, `PUT` 403; the
  read-only page shows the pin and the line, zoomed, with `data-marked-region` and a
  `[data-under-line]` entry. Shot `read-only`.
- **Clear.** Back as Sara on the front, Clear: no front row in `intake_pins` or `intake_strokes`,
  no line drawn. Shot `cleared`.

## Gotchas

- The drive ends with Clear on the front, so Sara's open intake is left without front marks for
  the next drive; it compares with the counts it found and taps a new spot per run.
- The sheet in the intake is driven by [intake](./intake.md), [touch](./touch.md) and
  [journey](./journey.md); the zoom on the named place and "Whole body" by
  [body-focus](./body-focus.md).
- Not driven: the back view, the muscles/skeleton switch, Zoom out and two-finger zoom (the
  pinch is in [atlas-v2](./atlas-v2.md)). Check them by hand on `/dev/pins?intake=<id>` after
  changing them.
