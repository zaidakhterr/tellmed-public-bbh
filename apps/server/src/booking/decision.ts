/**
 * Booking as one machine, pure. An intake's booking is `unoffered` until the
 * conversation offers times (stage `offered`), then `open` until it has an
 * appointment, then `booked`; an emergency intake is `closed` (the patient was
 * told to call 112) and is never offered times or booked. A slot is `free` or
 * `taken`; the unique (doctor, start) index has the last word on that.
 */
import { nextStage, type Stage } from "../intake/stage.ts";

export type Booking = "unoffered" | "open" | "booked" | "closed";

export type Slot = "free" | "taken";

export type BookingRefusal = "emergency" | "already_booked" | "not_offered" | "slot_taken";

export function bookingOf(stage: Stage, hasAppointment: boolean): Booking {
  if (nextStage(stage, "close") === undefined) return "closed";

  if (hasAppointment) return "booked";

  // Times exist only once the conversation offered them; a finished intake without one has none.
  return stage === "offered" ? "open" : "unoffered";
}

/** Why `slot` can't be booked for an intake in this state; undefined when it can. */
export function refuseBooking(booking: Booking, slot: Slot): BookingRefusal | undefined {
  switch (booking) {
    case "closed":
      return "emergency";
    case "booked":
      return "already_booked";
    case "unoffered":
      return "not_offered";
    case "open":
      return slot === "free" ? undefined : "slot_taken";
  }
}
