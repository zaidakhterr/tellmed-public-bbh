import assert from "node:assert/strict";
import { test } from "node:test";
import { endsStaffSession } from "./staffSession.ts";

test("a 401 to a clinic request, read or write, ends the staff session", () => {
  for (const address of [
    "/api/clinic/calendar?from=2026-11-23&days=7",
    "/api/clinic/members/abc",
    "/api/clinic/settings",
    "/api/clinic/me",
    "https://clinic.example/api/clinic/appointments/abc",
  ]) {
    assert.equal(endsStaffSession(address, 401), true, address);
  }
});

test("sign-in's own 401, other statuses and the patient's requests do not", () => {
  assert.equal(endsStaffSession("/api/clinic/login", 401), false);
  assert.equal(endsStaffSession("/api/clinic/demo-login", 401), false);
  assert.equal(endsStaffSession("/api/clinic/members", 403), false);
  assert.equal(endsStaffSession("/api/clinic/members", 200), false);
  assert.equal(endsStaffSession("/api/patient/me", 401), false);
  assert.equal(endsStaffSession("/api/clinicx/me", 401), false);
});
