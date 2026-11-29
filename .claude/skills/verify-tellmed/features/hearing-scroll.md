# Heard words stay in view

While the patient speaks, the faint bubble of words heard so far (`[data-hearing]`) grows at the
end of the conversation. The message window follows it word by word, so in a long conversation
the bubble never grows out of sight under the voice dock.

## How to get to it (user POV)

Open an intake with a conversation longer than the screen (`/c/demo/intake/<id>`), tap the
microphone and speak a long sentence.

## Driving it with verify.ts

Preconditions: baseline (README). No Gradium and no model call: a silent stand-in microphone, a
made-up voice token and a stand-in speech socket (`routeWebSocket`) that answers `ready` and
sends the words; it sends no `step`, so the turn never ends. The conversation is made long by
adding 24 turns to the answer of `GET /api/intake/:id` on its way to the page.

- Sara Yilmaz opens her open intake and turns voice on → the dock shows, the stand-in session
  opened, over 20 turns on screen.
- 44 words arrive one by one → after each, the bubble's lower edge is at or above the message
  window's (`state.json`: `readings`, `worstUnderWindow`); the bubble grew to several lines.

Without the scroll following the words the drive fails with the bubble 173 px below the window.
