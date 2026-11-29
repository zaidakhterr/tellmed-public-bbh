# Booking

At the end of an intake the patient gets a card of free appointment slots for their intake's
specialty (general practice when none is set) and books one with a tap. The card then confirms the
day, time and doctor; the clinic sees the appointment in its portal.

## Sub-features

- `slots-offered` the slot card lists free slots for the intake (`GET /api/booking/slots?intake=<id>`).
- `slot-book` tapping a slot books it; the card turns into the confirmation (`[data-booked]`).
- `slot-row` an `appointments` row with status `booked` exists for the intake.

## How to get to it (user POV)

- In the intake conversation, once the agent offers times: the card appears under the last line.
  Alone, for a signed-in patient: the dev page `/dev/slots?intake=<intake id>`, which this drive
  uses.

## Driving it with verify.ts

Preconditions:

- A ready run, and the open intake (`ctx.run.openIntakeId`, Sara Yilmaz) has no appointment yet.

- **Stage.** Booking needs the stage `offered`; the drive skips the conversation, so it sets the
  intake's `specialty_id` to the clinic's `general` specialty, as the offer does.
- **Sign in.** `ctx.signInPatient("Sara Yilmaz")`.
- **Offer.** `ctx.go("/dev/slots?intake=<openIntakeId>")`; the card `[data-intake="<id>"]` shows
  enabled slot buttons. The API's offer is recorded. Shot `slots`.
- **Book.** Click the first slot; `[data-intake="<id>"][data-booked]` appears. Shot `booked`.
- **Row.** `appointments` has exactly one row for the intake, status `booked`, with its doctor
  and time recorded.

## Gotchas

- Booking runs once per launch: a second run of this drive on the same instance fails its
  precondition because the open intake is already booked. Launch a new run to repeat it.
- Slots come from doctors' hours in the clinic's time zone (Europe/Berlin); on weekends only the
  doctor who works every day has slots.
- `/dev/slots` alone does not prove the intake path: [intake](./intake.md) and
  [journey](./journey.md) book from the card inside the conversation, and `intake` also drives the
  Morning chip, "More times", a typed time wish and a failed booking.
