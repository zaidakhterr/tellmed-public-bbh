import assert from "node:assert/strict";
import { test } from "node:test";
import { Hono } from "hono";
import { app } from "../app.ts";
import type { StaffRole, StaffSession } from "../db/sessions.ts";
import { hashPassword, requireAdmin, type StaffEnv, verifyPassword } from "../session.ts";
import { doctorLink, firstPassword, normaliseEmail, refuseChange } from "./memberRules.ts";
import { clinicTimezones, isClinicTimezone } from "./settings.ts";

const admin = "a0000000-0000-4000-8000-000000000001";
const other = "a0000000-0000-4000-8000-000000000002";
const member = "a0000000-0000-4000-8000-000000000003";

test("an admin can't remove their own account", () => {
  assert.equal(refuseChange(admin, admin, { kind: "remove" }, [admin, other]), "self");
});

test("an admin can't demote themselves, even with another admin left", () => {
  for (const role of ["reception", "doctor"] as const) {
    assert.equal(refuseChange(admin, admin, { kind: "role", role }, [admin, other]), "self");
  }
});

test("setting one's own role to admin again changes nothing and is allowed", () => {
  assert.equal(refuseChange(admin, admin, { kind: "role", role: "admin" }, [admin]), undefined);
});

test("an admin may remove or demote another admin while one admin stays", () => {
  assert.equal(refuseChange(admin, other, { kind: "remove" }, [admin, other]), undefined);
  assert.equal(
    refuseChange(admin, other, { kind: "role", role: "reception" }, [admin, other]),
    undefined,
  );
});

test("an admin may change and remove other accounts", () => {
  assert.equal(refuseChange(admin, member, { kind: "remove" }, [admin]), undefined);
  assert.equal(refuseChange(admin, member, { kind: "role", role: "admin" }, [admin]), undefined);
  assert.equal(refuseChange(admin, member, { kind: "role", role: "doctor" }, [admin]), undefined);
});

test("the only admin can't remove or demote their own account: the clinic keeps an admin", () => {
  assert.equal(refuseChange(admin, admin, { kind: "remove" }, [admin]), "last_admin");
  assert.equal(
    refuseChange(admin, admin, { kind: "role", role: "reception" }, [admin]),
    "last_admin",
  );
});

test("two admins demoting each other at once leave one admin", () => {
  // The second change runs after the first committed (the admin rows are locked), so it finds
  // its own account no longer an admin.
  assert.equal(
    refuseChange(admin, other, { kind: "role", role: "reception" }, [admin, other]),
    undefined,
  );
  assert.equal(
    refuseChange(other, admin, { kind: "role", role: "reception" }, [admin]),
    "not_admin",
  );
});

test("an account that is no longer an admin is refused", () => {
  assert.equal(refuseChange(member, other, { kind: "remove" }, [admin]), "not_admin");
});

const doctors = [
  { id: "d0000000-0000-4000-8000-000000000001", accountId: null },
  { id: "d0000000-0000-4000-8000-000000000002", accountId: member },
];

test("a doctor account needs one of the clinic's doctors with no account yet", () => {
  assert.deepEqual(doctorLink("doctor", doctors[0]?.id, doctors), { doctorId: doctors[0]?.id });
  assert.deepEqual(doctorLink("doctor", undefined, doctors), { refusal: "doctor_required" });
  assert.deepEqual(doctorLink("doctor", "d0000000-0000-4000-8000-000000000009", doctors), {
    refusal: "doctor_unknown",
  });
  assert.deepEqual(doctorLink("doctor", doctors[1]?.id, doctors), { refusal: "doctor_taken" });
});

test("a doctor account keeps its own doctor when its role is set again", () => {
  assert.deepEqual(doctorLink("doctor", doctors[1]?.id, doctors, member), {
    doctorId: doctors[1]?.id,
  });
});

test("every other role links to no doctor, whatever was sent", () => {
  for (const role of ["admin", "reception"] satisfies StaffRole[]) {
    assert.deepEqual(doctorLink(role, doctors[1]?.id, doctors), { doctorId: null });
  }
});

test("emails are compared trimmed and lower-cased", () => {
  assert.equal(
    normaliseEmail("  New.Member@Demo.TellMed.example "),
    "new.member@demo.tellmed.example",
  );
});

test("a first password is 12 readable random characters and verifies against its hash", async () => {
  const password = firstPassword();

  assert.match(password, /^[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}$/);
  assert.notEqual(firstPassword(), password);

  const stored = await hashPassword(password);

  assert.match(stored, /^scrypt\$/);
  assert.equal(stored.includes(password), false);
  assert.equal(await verifyPassword(password, stored), true);
});

test("the time zones on the list are all known to Intl; others are refused", () => {
  for (const zone of clinicTimezones) assert.equal(isClinicTimezone(zone), true, zone);
  assert.equal(isClinicTimezone("America/New_York"), false);
  assert.equal(isClinicTimezone("Europe/Atlantis"), false);
  assert.equal(isClinicTimezone(""), false);
});

function staffAs(role: StaffRole): StaffSession {
  return {
    id: admin,
    clinicId: "c0000000-0000-4000-8000-000000000001",
    clinicName: "Test clinic",
    name: "Test",
    email: "test@test.tellmed.example",
    role,
    doctorId: role === "doctor" ? (doctors[0]?.id ?? null) : null,
  };
}

test("requireAdmin answers 403 for reception and doctors, before the body is read", async () => {
  for (const role of ["admin", "reception", "doctor"] satisfies StaffRole[]) {
    const probe = new Hono<StaffEnv>()
      .use(async (c, next) => {
        c.set("staff", staffAs(role));
        await next();
      })
      .post("/", requireAdmin, (c) => c.json({ ok: true }));

    const response = await probe.request("/", { method: "POST", body: "{" });

    assert.equal(response.status, role === "admin" ? 200 : 403, role);
  }
});

const someId = "5eed0000-0000-4000-8000-000700000001";

test("every Members and Settings route answers 401 signed out, whatever the body", async () => {
  const json = { "content-type": "application/json" };

  const calls: [string, string, string?][] = [
    ["GET", "/api/clinic/members"],
    ["POST", "/api/clinic/members", "{"],
    [
      "POST",
      "/api/clinic/members",
      JSON.stringify({ name: "A", email: "a@b.example", role: "admin" }),
    ],
    ["PATCH", `/api/clinic/members/${someId}`, JSON.stringify({ role: "admin" })],
    ["PATCH", "/api/clinic/members/not-an-id", "{"],
    ["DELETE", `/api/clinic/members/${someId}`],
    ["GET", "/api/clinic/settings"],
    ["PUT", "/api/clinic/settings", "{"],
  ];

  for (const [method, path, body] of calls) {
    const response = await app.request(path, { method, headers: json, body });

    assert.equal(response.status, 401, `${method} ${path}`);
  }
});
