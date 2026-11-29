import assert from "node:assert/strict";
import { test } from "node:test";
import type { Stage } from "../intake/stage.ts";
import {
  type Booking,
  type BookingRefusal,
  bookingOf,
  refuseBooking,
  type Slot,
} from "./decision.ts";

test("an intake's booking state, from its stage and its appointment", () => {
  const table: [Stage, boolean, Booking][] = [
    ["asking", false, "unoffered"],
    ["asking", true, "booked"],
    ["offered", false, "open"],
    ["offered", true, "booked"],
    ["completed", false, "unoffered"],
    ["completed", true, "booked"],
    ["emergency", false, "closed"],
    ["emergency", true, "closed"],
  ];

  for (const [stage, hasAppointment, booking] of table) {
    assert.equal(bookingOf(stage, hasAppointment), booking, `${stage} ${hasAppointment}`);
  }
});

test("every booking request: only a free slot of an open booking is booked, never before the offer", () => {
  const table: [Booking, Slot, BookingRefusal | undefined][] = [
    ["open", "free", undefined],
    ["open", "taken", "slot_taken"],
    ["booked", "free", "already_booked"],
    ["booked", "taken", "already_booked"],
    ["unoffered", "free", "not_offered"],
    ["unoffered", "taken", "not_offered"],
    ["closed", "free", "emergency"],
    ["closed", "taken", "emergency"],
  ];

  for (const [booking, slot, refusal] of table) {
    assert.equal(refuseBooking(booking, slot), refusal, `${booking} ${slot}`);
  }
});
