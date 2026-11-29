/** Queries behind the body pins: who may see an intake's marks, and the pins and strokes themselves. */
import { withSql } from "@tellmed/partners/postgres";
import { ownerAccess } from "./writable.ts";

export type Pin = {
  id: string;
  view: "front" | "back";
  /** 0 to 1 across the shared body frame (`atlasFrame`), left to right. */
  x: number;
  /** 0 to 1 down the shared body frame, top to bottom. */
  y: number;
  /** The `data-part` id under the tap, best effort. */
  part: string | null;
  /** The atlas layer shown when the pin was dropped. */
  layer: string | null;
  note: string | null;
};

export type NewPin = Omit<Pin, "id">;

/** A freehand line the patient drew: [x, y] points, 0 to 1 on the body frame like a pin. */
export type Stroke = { view: "front" | "back"; points: [number, number][] };

/** `doctorIds`: the doctors of the intake's appointments (none before one is booked). */
export type IntakeOwner = {
  patientId: string;
  clinicId: string;
  status: string;
  doctorIds: string[];
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return uuid.test(value);
}

export async function intakeOwner(intakeId: string): Promise<IntakeOwner | undefined> {
  const rows = await withSql(
    (sql) => sql<IntakeOwner[]>`
      select i.patient_id as "patientId", i.clinic_id as "clinicId", i.status,
             array(
               select a.doctor_id::text from appointments a
               where a.intake_id = i.id and a.clinic_id = i.clinic_id
             ) as "doctorIds"
      from intakes i where i.id = ${intakeId}
    `,
  );

  return rows[0];
}

/** The two facts the picture zooms by. */
export async function intakePlace(
  intakeId: string,
): Promise<{ location?: string; complaint?: string }> {
  const rows = await withSql(
    (sql) => sql<{ location: string | null; complaint: string | null }[]>`
      select facts->>'location' as location, facts->>'complaint' as complaint
      from intakes where id = ${intakeId}
    `,
  );

  return { location: rows[0]?.location ?? undefined, complaint: rows[0]?.complaint ?? undefined };
}

export async function strokesFor(intakeId: string): Promise<Stroke[]> {
  return withSql(
    (sql) => sql<Stroke[]>`
      select view, points from intake_strokes where intake_id = ${intakeId}
      order by created_at, id
    `,
  );
}

export async function pinsFor(intakeId: string): Promise<Pin[]> {
  return withSql(
    (sql) => sql<Pin[]>`
      select id, view, x, y, part_id as part, layer, note
      from intake_pins where intake_id = ${intakeId}
      order by created_at, id
    `,
  );
}

/**
 * Replace every pin of the intake, and every stroke when `strokes` is given,
 * in one transaction. Without `strokes` the drawn lines stay as they are.
 * Undefined, and nothing changed, once the intake is no longer open.
 */
export async function replaceMarks(
  intakeId: string,
  pins: readonly NewPin[],
  strokes?: readonly Stroke[],
): Promise<{ pins: Pin[]; strokes: Stroke[] } | undefined> {
  const written = await withSql((sql) =>
    sql.begin(async (tx) => {
      // Two saves of one intake at once take turns on its row; without the lock both deletes
      // run before either insert and the marks of both saves are kept. Read under the lock, a
      // booking or an emergency that got there first leaves the marks as they were.
      const [row] = await tx<{ status: string }[]>`
        select status from intakes where id = ${intakeId} for update`;

      if (!row || ownerAccess(row.status) !== "write") return false;

      await tx`delete from intake_pins where intake_id = ${intakeId}`;

      // One by one keeps created_at in the order the patient dropped them.
      for (const pin of pins) {
        await tx`
          insert into intake_pins (intake_id, view, x, y, part_id, layer, note, created_at)
          values (${intakeId}, ${pin.view}, ${pin.x}, ${pin.y}, ${pin.part}, ${pin.layer},
                  ${pin.note}, clock_timestamp())
        `;
      }

      if (!strokes) return true;

      await tx`delete from intake_strokes where intake_id = ${intakeId}`;

      for (const stroke of strokes) {
        await tx`
          insert into intake_strokes (intake_id, view, points, created_at)
          values (${intakeId}, ${stroke.view}, ${tx.json(stroke.points)}, clock_timestamp())
        `;
      }

      return true;
    }),
  );

  if (!written) return undefined;

  return { pins: await pinsFor(intakeId), strokes: await strokesFor(intakeId) };
}
