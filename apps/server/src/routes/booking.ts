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
import { type Booking, bookingOf, refuseBooking } from "../booking/decision.ts";
import { candidatesFor, offerOf } from "../booking/offer.ts";
import { type Preference, withChange } from "../booking/preference.ts";
import { isBusy } from "../intake/inflight.ts";
import { closeAndReport } from "../intake/report.ts";
import { quietError } from "../intake/routeErrors.ts";
import { stageOf } from "../intake/stage.ts";
import { exclusive } from "../intake/turnLock.ts";
import { type PatientEnv, requirePatient } from "../session.ts";

const minute = 60 * 1000;

const closed = { error: "intake closed", reason: "emergency" } as const;

const unoffered = { error: "no times offered yet", reason: "not_offered" } as const;

const notFound = { error: "intake not found" } as const;

const busyAnswer = {
  error: "the intake's turn is still running",
  reason: "busy",
} as const;

/** The intake's booking state (`booking/decision.ts`), its appointment looked up first. */
async function bookingState(intake: BookingIntake): Promise<Booking> {
  return bookingOf(stageOf(intake), (await appointmentOf(intake.id)) !== undefined);
}

/** An emergency intake, or one the conversation has not offered times yet, gets no card. */
function noCard(booking: Booking) {
  if (booking === "closed") return closed;

  return booking === "unoffered" ? unoffered : undefined;
}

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

    const refused = noCard(await bookingState(intake));

    if (refused) return c.json(refused, 409);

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

      const refused = noCard(await bookingState(intake));

      if (refused) return c.json(refused, 409);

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

      // The owner first: another patient's intake id never enters that intake's queue or lock.
      if (!(await intakeOf(body.intakeId, c.var.patient.id))) return c.json(notFound, 404);

      // After the intake's turn in flight (here or on another instance), so the booking and an
      // emergency turn never overlap, and the report reads the whole conversation.
      const answer = await exclusive(body.intakeId, () => book(c.var.patient.id, body));

      if (isBusy(answer)) return c.json(busyAnswer, 409);

      if ("refused" in answer) return c.json(answer.refused, answer.status);

      return c.json(answer.booked);
    },
  )
  // Errors are logged by class only: a model error can quote the patient's words.
  .onError(quietError);

type BookBody = { intakeId: string; doctorId: string; startsAt: string };

type BookAnswer =
  | {
      refused: typeof notFound | { error: string; reason?: ReturnType<typeof refuseBooking> };
      status: 404 | 409;
    }
  | {
      booked: { appointmentId: string; startsAt: string; doctorName: string; clinicName: string };
    };

/** The booking itself, run under the intake's turn lock. */
async function book(patientId: string, body: BookBody): Promise<BookAnswer> {
  const intake = await intakeOf(body.intakeId, patientId);

  if (!intake) return { refused: notFound, status: 404 };

  // Only after the offer, once, and never for an emergency (the insert checks it again).
  const refusal = refuseBooking(await bookingState(intake), "free");

  if (refusal) return { refused: { error: "not bookable", reason: refusal }, status: 409 };

  // Any free slot of the intake's doctors inside their hours can be booked, shown or not.
  const startsAt = new Date(body.startsAt);
  const { doctors, slots } = await candidatesFor(intake);
  const doctor = doctors.find((d) => d.id === body.doctorId);

  const free = slots.some(
    (s) => s.doctorId === body.doctorId && s.startsAt.getTime() === startsAt.getTime(),
  );

  if (!doctor || !free) return { refused: { error: "slot taken" }, status: 409 };

  const endsAt = new Date(startsAt.getTime() + doctor.slotMinutes * minute);

  const appointmentId = await insertAppointment({
    intake,
    doctorId: doctor.id,
    startsAt,
    endsAt,
  });

  if (!appointmentId) return { refused: { error: "slot taken" }, status: 409 };

  // The insert closed the intake in its transaction; this starts the report (and repeats the
  // close harmlessly). The browser's finish call after it is only a repeat too.
  await closeAndReport(intake.id);

  return {
    booked: {
      appointmentId,
      startsAt: startsAt.toISOString(),
      doctorName: doctor.name,
      clinicName: intake.clinicName,
    },
  };
}
