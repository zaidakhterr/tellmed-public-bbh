/** The slots offered for an intake: its doctors' free slots, filtered by its wishes, spread out. */
import { type BookingIntake, busyOf, type Doctor, doctorsFor, hoursOf } from "./db.ts";
import { type Offer, offerFor, type Preference } from "./preference.ts";
import { type DoctorSlot, freeSlots } from "./slots.ts";

/**
 * How far ahead slots are offered and can be booked. One window for both, so
 * a later slot the patient asked for ("next week") is also bookable.
 */
export const bookingDays = 21;

export type Candidates = { doctors: Doctor[]; slots: DoctorSlot[] };

/** Every free slot of every matching doctor in the booking window. */
export async function candidatesFor(intake: BookingIntake, now = new Date()): Promise<Candidates> {
  const doctors = await doctorsFor(intake);
  const ids = doctors.map((d) => d.id);
  const [hours, busy] = await Promise.all([hoursOf(ids), busyOf(ids, now)]);

  const slots = doctors.flatMap((doctor) =>
    freeSlots({
      hours: hours.get(doctor.id) ?? [],
      slotMinutes: doctor.slotMinutes,
      busy: busy.get(doctor.id) ?? [],
      now,
      timeZone: intake.timeZone,
      days: bookingDays,
    }).map((startsAt) => ({ doctorId: doctor.id, startsAt })),
  );

  return { doctors, slots };
}

export type OfferedSlot = { doctorId: string; doctorName: string; startsAt: string };

export type ShownOffer = { slots: OfferedSlot[]; matched: boolean };

/** The offer for this intake and preference (the stored one unless given). */
export async function offerOf(intake: BookingIntake, preference?: Preference): Promise<ShownOffer> {
  const { doctors, slots } = await candidatesFor(intake);
  const names = new Map(doctors.map((d) => [d.id, d.name]));
  const offer: Offer = offerFor(slots, preference ?? intake.preference, intake.timeZone);

  return {
    matched: offer.matched,
    slots: offer.slots.map((slot) => ({
      doctorId: slot.doctorId,
      doctorName: names.get(slot.doctorId) ?? "",
      startsAt: slot.startsAt.toISOString(),
    })),
  };
}
