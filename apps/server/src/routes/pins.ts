import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { intakeClinicalAccess } from "../clinic/access.ts";
import { focusFor, regionOf } from "../pins/regions.ts";
import {
  intakeOwner,
  intakePlace,
  isUuid,
  type Pin,
  pinsFor,
  replaceMarks,
  type Stroke,
  strokesFor,
} from "../pins/store.ts";
import { closedRefusal, type MarksAccess, ownerAccess } from "../pins/writable.ts";
import {
  type EitherEnv,
  type PatientSession,
  requireEither,
  type StaffSession,
} from "../session.ts";

const pinInput = z.object({
  view: z.enum(["front", "back"]),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  part: z.string().max(80).nullable(),
  layer: z.string().max(80).nullable(),
  note: z.string().max(500).nullable().default(null),
});

const unit = z.number().min(0).max(1);

const strokeInput = z.object({
  view: z.enum(["front", "back"]),
  points: z
    .array(z.tuple([unit, unit]))
    .min(1)
    .max(200),
});

/** `strokes` left out keeps the drawn lines as they are (older callers send pins only). */
const replaceBody = z.object({
  pins: z.array(pinInput).max(50),
  strokes: z.array(strokeInput).max(40).optional(),
});

type Viewer = { patient?: PatientSession; staff?: StaffSession };

/**
 * What this viewer may do with the intake's pins: the patient who owns it reads,
 * and writes while the intake is open (`pins/writable.ts`); staff of its clinic only read, and only through an appointment `clinic/access.ts`
 * lets them see (a doctor: one booked with them; admin and reception: any of the clinic's). An
 * intake with no appointment is nobody's on the staff side. Anyone else learns nothing.
 */
async function access(intakeId: string, viewer: Viewer): Promise<MarksAccess> {
  if (!isUuid(intakeId)) return "none";

  const owner = await intakeOwner(intakeId);

  if (!owner) return "none";

  if (viewer.patient?.id === owner.patientId) return ownerAccess(owner.status);

  const { staff } = viewer;

  if (staff?.clinicId === owner.clinicId && intakeClinicalAccess(staff, owner.doctorIds)) {
    return "read";
  }

  return "none";
}

/**
 * Where the marks are, for the clinic: the side with more marks, and the region
 * most of them fall in. Each pin and each stroke (by its middle) is one mark.
 */
function markedPlace(pins: Pin[], strokes: Stroke[]) {
  const marks = [
    ...pins.map((pin) => ({ view: pin.view, x: pin.x, y: pin.y })),
    ...strokes.map((stroke) => {
      const count = stroke.points.length || 1;
      let x = 0;
      let y = 0;

      for (const [px, py] of stroke.points) {
        x += px;
        y += py;
      }

      return { view: stroke.view, x: x / count, y: y / count };
    }),
  ];

  if (marks.length === 0) return null;

  const front = marks.filter((mark) => mark.view === "front");
  const back = marks.filter((mark) => mark.view === "back");
  const view = front.length >= back.length ? "front" : "back";

  return { view, region: regionOf(view, view === "front" ? front : back) ?? null } as const;
}

/** Pins and drawn strokes on the body picture, and where the picture opens. */
export const pins = new Hono<EitherEnv>()
  .use(requireEither)
  .get("/:intakeId", async (c) => {
    const intakeId = c.req.param("intakeId");
    const allowed = await access(intakeId, c.var);

    if (allowed === "none") return c.json({ error: "intake not found" }, 404);

    const [saved, strokes, place] = await Promise.all([
      pinsFor(intakeId),
      strokesFor(intakeId),
      intakePlace(intakeId),
    ]);

    return c.json(
      {
        pins: saved,
        strokes,
        canEdit: allowed === "write",
        focus: focusFor(place) ?? null,
        marked: markedPlace(saved, strokes),
      },
      200,
    );
  })
  .put("/:intakeId", zValidator("json", replaceBody), async (c) => {
    const intakeId = c.req.param("intakeId");
    const allowed = await access(intakeId, c.var);

    if (allowed === "none") return c.json({ error: "intake not found" }, 404);

    if (allowed === "read") return c.json({ error: "staff cannot change pins" }, 403);

    if (allowed === "closed") return c.json(closedRefusal, 409);

    const { pins: next, strokes } = c.req.valid("json");
    const saved = await replaceMarks(intakeId, next, strokes);

    // Closed between the check and the save: refused the same way.
    if (!saved) return c.json(closedRefusal, 409);

    return c.json({ ...saved, canEdit: true }, 200);
  });
