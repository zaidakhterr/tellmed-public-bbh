import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import {
  appointmentOf,
  type BookingIntake,
  insertAppointment,
  intakeOf,
  savePreference,
} from "../booking/db.ts";
import { bookingOf } from "../booking/decision.ts";
import { candidatesFor, offerOf } from "../booking/offer.ts";
import { type Preference, withChange } from "../booking/preference.ts";
import { closeAndReport } from "../intake/report.ts";
import { stageOf } from "../intake/stage.ts";
import { type PatientEnv, requirePatient } from "../session.ts";

const minute = 60 * 1000;

const closed = { error: "intake closed" } as const;

const notFound = { error: "intake not found" } as const;

/** An emergency intake is offered no times. */
const isClosed = (intake: BookingIntake) => bookingOf(stageOf(intake), false) === "closed";

/** What the card shows: the booked appointment, or the offer for the stored preference. */
async function cardOf(intake: BookingIntake, preference: Preference = intake.preference) {
  const booked = await appointmentOf(intake.id);
  const offer = booked ? { slots: [], matched: true } : await offerOf(intake, preference);

  return {
    timeZone: intake.timeZone,
    clinicName: intake.clinicName,
    preference,
    booked: booked ?? null,
    ...offer,
  };
}

/** Free slots, the patient's time wishes and booking, for the signed-in patient's own intake. */
export const booking = new Hono<PatientEnv>()
  .use(requirePatient)
  .get("/slots", zValidator("query", z.object({ intake: z.uuid() })), async (c) => {
    const intake = await intakeOf(c.req.valid("query").intake, c.var.patient.id);

    if (!intake) return c.json(notFound, 404);

    if (isClosed(intake)) return c.json(closed, 409);

    return c.json(await cardOf(intake));
  })
  // The card's own controls: morning, afternoon, any time, or the next times after those shown.
  .post(
    "/preference",
    zValidator(
      "json",
      z.object({ intakeId: z.uuid(), change: z.enum(["morning", "afternoon", "any", "more"]) }),
    ),
    async (c) => {
      const body = c.req.valid("json");
      const intake = await intakeOf(body.intakeId, c.var.patient.id);

      if (!intake) return c.json(notFound, 404);

      if (isClosed(intake)) return c.json(closed, 409);

      const shown = await offerOf(intake);
      const preference = withChange(intake.preference, body.change, shown.slots.at(-1)?.startsAt);

      await savePreference(intake.id, preference);

      return c.json(await cardOf(intake, preference));
    },
  )
  .post(
    "/book",
    zValidator(
      "json",
      z.object({
        intakeId: z.uuid(),
        doctorId: z.uuid(),
        startsAt: z.iso.datetime({ offset: true }),
      }),
    ),
    async (c) => {
      const body = c.req.valid("json");
      const intake = await intakeOf(body.intakeId, c.var.patient.id);

      if (!intake) return c.json(notFound, 404);

      // Any free slot of the intake's doctors inside their hours can be booked, shown or not.
      const startsAt = new Date(body.startsAt);
      const { doctors, slots } = await candidatesFor(intake);
      const doctor = doctors.find((d) => d.id === body.doctorId);

      const free = slots.some(
        (s) => s.doctorId === body.doctorId && s.startsAt.getTime() === startsAt.getTime(),
      );

      if (!doctor || !free) return c.json({ error: "slot taken" }, 409);

      const endsAt = new Date(startsAt.getTime() + doctor.slotMinutes * minute);

      const appointmentId = await insertAppointment({
        intake,
        doctorId: doctor.id,
        startsAt,
        endsAt,
      });

      if (!appointmentId) return c.json({ error: "slot taken" }, 409);

      // The booking itself closes the intake and starts the report; the browser's finish call
      // after it is only a harmless repeat.
      await closeAndReport(intake.id);

      return c.json({
        appointmentId,
        startsAt: startsAt.toISOString(),
        doctorName: doctor.name,
        clinicName: intake.clinicName,
      });
    },
  );
