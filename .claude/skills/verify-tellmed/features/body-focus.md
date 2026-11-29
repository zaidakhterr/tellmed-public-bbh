# Body focus

The body picture opens zoomed on the place the patient talked about. The server reads the
intake's `location` and `complaint` facts (English or German) through a keyword table and returns
a `focus` region with its view and rectangle; the picture glides to it, and "Whole body" zooms
out. No match: the whole body, as before. A one-line hint ("Circle or tap where it hurts") sits
on the picture until the first touch.

## Sub-features

- `focus-neck` "neck" opens the front view on the neck and shoulders.
- `focus-knee` "rechtes Knie" opens the front view on the right knee (the viewer's left).
- `focus-back` "lower back" opens the back view.
- `start-hint` the hint shows before the first touch (`[data-start-hint]` with
  `aria-hidden="false"`) and fades out on it (`aria-hidden="true"`).
- `whole-body` the "Whole body" button zooms out (`data-zoom="1.00"`).

## How to get to it (user POV)

- In the intake, when the agent asks for the body picture after the patient said where it
  hurts. Alone: `/dev/pins?intake=<id>` for the signed-in patient who owns the intake.

## Driving it with verify.ts

Preconditions: a ready run; Sara Yilmaz from the seed (`ctx.run.openIntakeId` gives her clinic).

- **Setup.** For each phrase, insert a completed intake for Sara with `facts.location` set (the
  conversation that writes facts needs Gemini; the [journey](./journey.md) covers that path).
- **Open.** `GET /api/pins/<id>` answers the expected `focus.region`; `/dev/pins?intake=<id>`
  shows `section[data-focus=<region>]` with the expected `data-view` and `data-zoom` above 1, and
  `[data-start-hint]` showing. Shots `neck`, `right-knee`, `lower-back`.
- **Whole body.** The "Whole body" button (there only while zoomed in); `data-zoom="1.00"`. Shot
  `whole-body`.
- **First touch.** A click on the picture; the hint's `aria-hidden` turns `true`. Shot `hint-gone`.

## Gotchas

- Each run adds three completed intakes for Sara (and the last step leaves a pin on the third);
  nothing reads them but this drive.
- The hint stays in the page and fades (`opacity-0`), which Playwright still calls visible: read
  `aria-hidden`, not visibility.
- English only: it presses the "Whole body" button by its English name, so don't run it with
  `--lang de`.
- The keyword table and the mirroring are unit-tested in `apps/server/src/pins/regions.test.ts`.
