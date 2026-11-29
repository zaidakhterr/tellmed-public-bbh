import assert from "node:assert/strict";
import { test } from "node:test";
import type { StaffRole } from "../db/sessions.ts";
import {
  appointmentAccess,
  appointmentScope,
  inScope,
  intakeClinicalAccess,
  type StaffViewer,
} from "./access.ts";
import { type AppointmentRow, visibleRows } from "./appointments.ts";
import { dayHours } from "./calendar.ts";

const own = "doctor-own";
const other = "doctor-other";

const doctor: StaffViewer = { role: "doctor", doctorId: own };
const unlinked: StaffViewer = { role: "doctor", doctorId: null };
const admin: StaffViewer = { role: "admin", doctorId: null };
const reception: StaffViewer = { role: "reception", doctorId: null };

test("a doctor sees their own appointments, with the clinical part", () => {
  assert.deepEqual(appointmentAccess(doctor, own), { appointment: true, clinical: true });
});

test("a doctor sees nothing of another doctor's appointment", () => {
  assert.deepEqual(appointmentAccess(doctor, other), { appointment: false, clinical: false });
});

test("a doctor account with no doctor sees no appointment at all", () => {
  assert.deepEqual(appointmentAccess(unlinked, own), { appointment: false, clinical: false });
  assert.deepEqual(appointmentAccess(unlinked, other), { appointment: false, clinical: false });
  assert.equal(intakeClinicalAccess(unlinked, []), false);
});

test("admin and reception see every appointment of the clinic, with the clinical part", () => {
  for (const viewer of [admin, reception]) {
    for (const doctorId of [own, other]) {
      assert.deepEqual(appointmentAccess(viewer, doctorId), { appointment: true, clinical: true });
    }
  }
});

test("an admin or reception account that names a doctor still sees every doctor", () => {
  for (const role of ["admin", "reception"] satisfies StaffRole[]) {
    assert.equal(appointmentAccess({ role, doctorId: own }, other).appointment, true);
  }
});

test("the list scope agrees with the single-appointment answer", () => {
  for (const viewer of [doctor, unlinked, admin, reception]) {
    const scope = appointmentScope(viewer);

    for (const doctorId of [own, other]) {
      assert.equal(inScope(scope, doctorId), appointmentAccess(viewer, doctorId).appointment);
    }
  }
});

test("a doctor reads an intake's body picture only when one of its appointments is theirs", () => {
  assert.equal(intakeClinicalAccess(doctor, [own]), true);
  assert.equal(intakeClinicalAccess(doctor, [other, own]), true);
  assert.equal(intakeClinicalAccess(doctor, [other]), false);
  // No appointment yet: not a doctor's to read.
  assert.equal(intakeClinicalAccess(doctor, []), false);
});

test("admin and reception read a booked intake's body picture, never an unbooked one", () => {
  for (const viewer of [admin, reception]) {
    assert.equal(intakeClinicalAccess(viewer, [other]), true);
    assert.equal(intakeClinicalAccess(viewer, [own, other]), true);
    // No appointment: no clinic screen shows it, so staff get the same 404 as for a stranger.
    assert.equal(intakeClinicalAccess(viewer, []), false);
  }
});

/** Viewer, the doctors of the intake's appointments, and whether staff may read its marks. */
const intakeTable: [StaffViewer, string[], boolean][] = [
  [doctor, [], false],
  [doctor, [own], true],
  [doctor, [other], false],
  [doctor, [other, own], true],
  [unlinked, [], false],
  [unlinked, [own], false],
  [admin, [], false],
  [admin, [own], true],
  [reception, [], false],
  [reception, [other], true],
];

test("every staff read of an intake's marks follows an appointment the account may see", () => {
  for (const [viewer, doctorIds, allowed] of intakeTable) {
    assert.equal(intakeClinicalAccess(viewer, doctorIds), allowed, `${viewer.role} ${doctorIds}`);
  }
});

function row(id: string, doctorId: string): AppointmentRow {
  return {
    id,
    startsAt: new Date(0),
    endsAt: new Date(0),
    status: "booked",
    patientName: "Test",
    doctorName: doctorId,
    doctorId,
    intakeId: null,
    intakeStatus: null,
    summary: "summary",
  };
}

test("a doctor's lists keep only their own rows; reception's keep all", () => {
  const rows = [row("a", own), row("b", other), row("c", own)];

  assert.deepEqual(
    visibleRows(doctor, rows).map((r) => r.id),
    ["a", "c"],
  );
  assert.deepEqual(visibleRows(unlinked, rows), []);
  assert.deepEqual(visibleRows(reception, rows), rows);
  assert.deepEqual(visibleRows(admin, rows), rows);
});

test("opening hours span the earliest start and latest end per weekday", () => {
  assert.deepEqual(
    dayHours([
      { weekday: 1, starts: "08:00", ends: "16:00" },
      { weekday: 1, starts: "09:00", ends: "18:00" },
      { weekday: 6, starts: "09:00", ends: "13:00" },
    ]),
    [
      { weekday: 1, starts: "08:00", ends: "18:00" },
      { weekday: 6, starts: "09:00", ends: "13:00" },
    ],
  );
  assert.deepEqual(dayHours([]), []);
});
