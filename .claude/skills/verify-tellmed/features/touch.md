# Touch and motion

How the patient's screens feel under a finger. The body picture's sheet slides up from the bottom
edge and has a grab handle: dragged a little it follows the finger and snaps back, dragged far or
flicked it closes from where the finger left it. A pressed button eases to its smaller size. With
text twice as large nothing is cut off or pushed off the screen. Toasts follow the app's theme
(the `dark` class, not the system) and the page's font, and the same failure shows one toast.

## Sub-features

- `slide` `[data-slot="sheet-content"]` transitions `translate` (and opacity) over
  `--duration-sheet`, so it is seen on its way up; it leaves in `--duration-sheet-out`.
- `picture-drag` one finger dragged across the body picture in the sheet stores no pin and no
  line (rows and counts stay 0), there is no Draw, Pin or Undo button, and the sheet stays put.
- `handle` `[data-slot="sheet-handle"]` on a bottom sheet: a 60 px drag moves the sheet 60 px and
  lets it snap back; a 300 px drag closes it, which counts as × (no mark: `body-skipped`, the agent
  asks once more, `facts.body_map` is `reasked`).
- `press` a button's transition names `scale`, so `active:scale-[0.97]` eases.
- `large-text` with the root font size at 200%, Send stays inside the screen, the page is no
  wider than the screen, and the answer field's text grows with it.
- `toast` `[data-sonner-toaster]` has `data-sonner-theme` `light`, and `dark` once `<html>` has
  the `dark` class; a toast's font is the page's; a second failed send updates the same toast.

## How to get to it (user POV)

- In the intake, answer until the agent asks for the body picture; the sheet opens. Drag the
  small bar at its top down, or tap "Show on body" to open it again.

## Driving it with verify.ts

Preconditions: a ready run and a Gemini key (two or three live turns until the body picture is
asked for). A new patient per run, so it repeats; `--lang de` for German.

- **Open.** `startAsNewPatient(ctx)`, typed answers until the sheet shows. Shot `sheet-open`.
- **Picture drag.** One finger (CDP touch events) across the middle of the picture: no
  `intake_pins` or `intake_strokes` row, both counts 0, no tool buttons, the sheet's top unchanged
  (`pictureDrag`).
- **Short drag.** Mouse down on the handle, 60 px down in steps, up: the sheet's top was 60 px
  lower while held and is back afterwards (`state.json` `shortDrag`).
- **Long drag.** 300 px down and up: the sheet is gone, the agent's re-ask arrives, and the intake's
  `facts.body_map` is `reasked` (`longDrag`). Shot `sheet-dragged-shut`.
- **Slide.** "Show on body": the sheet's top is sampled every 40 ms; it starts far below where
  it settles (`slide`).
- **Press.** The Done button's `transition-property` holds `scale` (`press`).
- **Large text.** `html { font-size: 200% }`: Send's box ends inside 844 px, no sideways
  overflow, the field's computed font size is 32 px (`largeText`). Shot `large-text`.
- **Toast.** With the system set to dark (`emulateMedia`), the turn's request is aborted: one
  toast, `light`, in the page's font; aborted again, still one; the `dark` class turns the toaster
  `dark` (`toast`). Shot `toast`.

## Gotchas

- The drive drags with the mouse (pointer events), which proves the handle's logic; how the drag
  feels under a real finger, and whether the browser's own gestures stay out of it
  (`touch-action: none` on the handle), needs a phone.
- The slide check samples a running transition: on a very slow machine the first sample could
  come late. It needs one sample at least 100 px from the resting place, of ten.
- Root font size 200% stands in for the reader's text size setting. A phone's page zoom also
  shrinks the viewport, which this does not reproduce.
- Under reduced motion the sheet only fades; the drive runs without it.
