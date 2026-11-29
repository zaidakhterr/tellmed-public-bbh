# Microphone gate

The microphone keeps other voices in the room out of the transcript: a near-field gate passes the
patient's audio untouched only while it is clearly louder than the room, and sends silence
otherwise, so the room's words don't reach Gradium or keep a turn open. `/dev/voice` shows its
meter, threshold, room and speaker levels and state (`learning`, `gating`, `loud`, `off`), what the
browser granted for the microphone (automatic gain control off, voice isolation where supported),
and a switch to turn the gate off for comparison, remembered per browser.

## Sub-features

- `gate`: the decision (`apps/web/src/voice/gate.ts`), unit-tested on synthetic level sequences.
- `switch`: "Keep other voices out" on `/dev/voice`, on by default, stored as `tellmed.voice.gate`.
- `meter`: level bar, threshold mark and readings on `/dev/voice` while listening
  (`[data-testid="voice-gate"]` with `data-open` and `data-mode`).
- `microphone`: the granted settings line (`[data-testid="voice-microphone"]`).

## How to get to it (user POV)

Sign in (patient link or clinic login), open `/dev/voice`, tap Start and talk; the meter shows the
gate opening on your voice and staying closed while others talk. Untick "Keep other voices out" to
compare.

## Driving it with verify.ts

Preconditions: baseline (README). No live voice session: the drive covers the switch only.

- Open `/dev/voice` → the switch is on and no meter shows before listening.
- Untick it and reload → still off, `localStorage["tellmed.voice.gate"]` is `"0"`.
- Tick it and reload → on again.

## Gotchas

- The meter, the microphone line and the gate's effect need a microphone and a live Gradium
  session, which drives must not open. To check by hand, feed a WAV to headless Chrome as a fake
  microphone (`--use-file-for-fake-audio-capture=<wav>%noloop`) on `/dev/voice` with "Speak each
  utterance back" unticked, so only one Gradium session opens.
- Chrome's noise suppression drops the gaps between a background speaker's words to about −85 dB,
  much quieter than the file; tune the gate on what the page's meter reports, not on the WAV.
- After 4 s with nothing above the threshold (outside the agent's replies) the gate lowers its
  speaker level, so a patient who moved away is cut for about 5 s at most, and another voice alone
  gets through after about 5 s. The unit tests pin both numbers.
- Only `/dev/voice` shows the gate's meter. The intake screen runs the gate and shows one line
  when the room is too loud (`[data-testid="room-loud"]`), and pauses the microphone while the
  body picture is open; both need a live microphone, so no drive reaches them (see
  [expressive](./expressive.md)).
