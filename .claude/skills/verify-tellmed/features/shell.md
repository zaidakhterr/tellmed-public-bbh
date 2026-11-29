# Shell

Every screen sits in one page frame with a home link and an English/German switcher (the clinic
portal brings its own). The home page is the patient's call screen for the demo clinic: its name,
one line and a "Call TellMed" button. Nothing on it leads to the clinic portal, which opens only by
its address. The chosen language is remembered across reloads; an unknown path says the page does
not exist.

## Sub-features

- `home` `/` shows the demo clinic's name as the H1 and the call button; no link to `/clinic`.
- `language-default` an `en-US` browser starts in English (`de-DE` in German).
- `language-switch` the switcher changes every string at once and survives a reload (localStorage).
- `clinic-page` `/c/demo` shows the same call screen.
- `home-link` the frame's logo link (labelled "TellMed home") returns to `/`.
- `call-signed-out` Call without a sign-in shows the phone number field.
- `clinic-by-address` `/clinic` opens the portal.
- `not-found` an unknown path shows the not-found line inside the frame.

## How to get to it (user POV)

- Open the app's root URL on a phone.
- The language switcher is at the top right of every patient screen.

## Driving it with verify.ts

Preconditions:

- A ready run. The drive changes only the browser's localStorage.

- **Home.** `ctx.go("/")`; the button "Call TellMed" and an H1 appear; `a[href^="/clinic"]` count
  is 0. In `getByRole("group", { name: "Language" })`, `button[lang="en"]` has
  `aria-pressed="true"`. Shot `home-en`.
- **Switch language.** Click `button[lang="de"]`; "TellMed anrufen" appears; reload; it is still
  German. localStorage is recorded. Shot `home-de-after-reload`. Click `button[lang="en"]` back.
- **Clinic page.** `ctx.go("/c/demo")`; the call button. Shot `patient-entry`. Click the frame
  link labelled "TellMed home"; back on `/`.
- **Call signed out.** Click "Call TellMed"; `#phone` appears. Shot `home-phone`.
- **Clinic by address.** `ctx.go("/clinic")`; an H1 shows. Shot `clinic`.
- **Not found.** `ctx.go("/no-such-page")`; "This page does not exist." shows. Shot `not-found`.

## Gotchas

- Match the call button with `exact: true`: Playwright matches role names by substring.
- English only: it asserts an English start and English copy, so don't run it with `--lang de`.
  The German switch is covered inside it.
