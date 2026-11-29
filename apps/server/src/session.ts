/**
 * Sign-in for patients and staff. Tokens are 32 random bytes in base64url;
 * only their SHA-256 hash is stored. A patient's link token is also their
 * session (cookie `tm_patient`); staff get a session token on login
 * (cookie `tm_staff`).
 */
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import {
  deleteStaffSession,
  insertPatientLink,
  insertStaffSession,
  type PatientSession,
  patientByLink,
  type StaffSession,
  staffBySession,
} from "./db/sessions.ts";

export type { PatientSession, StaffSession } from "./db/sessions.ts";

export const PATIENT_COOKIE = "tm_patient";
export const STAFF_COOKIE = "tm_staff";

const hour = 60 * 60 * 1000;
const patientLinkHours = 24;
const staffSessionHours = 24 * 7;

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function deriveKey(password: string, salt: Buffer, length: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, length, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

/** Hash a staff password as `scrypt$<salt>$<key>`, both base64url. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt, 64);

  return `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [kind, salt, key] = stored.split("$");

  if (kind !== "scrypt" || !salt || !key) return false;

  const expected = Buffer.from(key, "base64url");
  const actual = await deriveKey(password, Buffer.from(salt, "base64url"), expected.length);

  return timingSafeEqual(actual, expected);
}

/** A sign-in link token for this patient, valid 24 hours. */
export async function createPatientLink(patientId: string): Promise<string> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + patientLinkHours * hour);

  await insertPatientLink(patientId, hashToken(token), expiresAt);

  return token;
}

export async function patientForToken(token: string): Promise<PatientSession | undefined> {
  return patientByLink(hashToken(token));
}

const cookieOptions = {
  httpOnly: true,
  sameSite: "Lax",
  path: "/",
  secure: process.env.NODE_ENV === "production",
} as const;

export function setPatientCookie(c: Context, token: string): void {
  setCookie(c, PATIENT_COOKIE, token, { ...cookieOptions, maxAge: patientLinkHours * 3600 });
}

/** Start a staff session and set its cookie. */
export async function startStaffSession(c: Context, staffId: string): Promise<void> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + staffSessionHours * hour);

  await insertStaffSession(staffId, hashToken(token), expiresAt);
  setCookie(c, STAFF_COOKIE, token, { ...cookieOptions, maxAge: staffSessionHours * 3600 });
}

export async function endStaffSession(c: Context): Promise<void> {
  const token = getCookie(c, STAFF_COOKIE);

  if (token) await deleteStaffSession(hashToken(token));
  deleteCookie(c, STAFF_COOKIE, { path: "/" });
}

async function currentPatient(c: Context): Promise<PatientSession | undefined> {
  const token = getCookie(c, PATIENT_COOKIE);

  return token ? patientForToken(token) : undefined;
}

async function currentStaff(c: Context): Promise<StaffSession | undefined> {
  const token = getCookie(c, STAFF_COOKIE);

  return token ? staffBySession(hashToken(token)) : undefined;
}

export type PatientEnv = { Variables: { patient: PatientSession } };

export type StaffEnv = { Variables: { staff: StaffSession } };

export type EitherEnv = { Variables: { patient?: PatientSession; staff?: StaffSession } };

/** 401 unless a patient is signed in; sets `c.var.patient`. */
export const requirePatient = createMiddleware<PatientEnv>(async (c, next) => {
  const patient = await currentPatient(c);

  if (!patient) return c.json({ error: "not signed in" }, 401);
  c.set("patient", patient);
  await next();
});

/** 401 unless a staff member is signed in; sets `c.var.staff`. */
export const requireStaff = createMiddleware<StaffEnv>(async (c, next) => {
  const staff = await currentStaff(c);

  if (!staff) return c.json({ error: "not signed in" }, 401);
  c.set("staff", staff);
  await next();
});

/**
 * 403 unless the signed-in staff member is an admin. Put it right after `requireStaff` and
 * before any validator, so a non-admin gets 403 whatever the body. The role is read from the
 * database on every request, so a demoted admin loses access at once.
 */
export const requireAdmin = createMiddleware<StaffEnv>(async (c, next) => {
  if (c.var.staff.role !== "admin") return c.json({ error: "admins only" }, 403);
  await next();
});

/** 401 unless a patient or a staff member is signed in; sets whichever is. */
export const requireEither = createMiddleware<EitherEnv>(async (c, next) => {
  const [patient, staff] = await Promise.all([currentPatient(c), currentStaff(c)]);

  if (!patient && !staff) return c.json({ error: "not signed in" }, 401);

  if (patient) c.set("patient", patient);

  if (staff) c.set("staff", staff);
  await next();
});
