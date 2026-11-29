/**
 * Sign-in for patients and staff. Tokens are 32 random bytes in base64url;
 * only their SHA-256 hash is stored. A patient's texted link is good for 30
 * minutes; opening it starts a session of its own (cookie `tm_patient`, 90
 * days, renewed with use; `patient/sessionRules.ts`). Staff get a session
 * token on login (cookie `tm_staff`).
 */
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import {
  deletePatientSession,
  deleteStaffSession,
  insertPatientLink,
  insertPatientSession,
  insertStaffSession,
  linkByHash,
  type PatientLink,
  type PatientSession,
  patientBySession,
  renewPatientSession,
  type StaffSession,
  staffBySession,
} from "./db/sessions.ts";
import { secureCookie } from "./guard/secureCookie.ts";
import { admitPatientLink, type LinkRequest } from "./patient/linkStore.ts";
import {
  linkExpiry,
  linkMinutes,
  linkState,
  sessionDays,
  sessionExpiry,
  sessionGood,
  shouldRenew,
} from "./patient/sessionRules.ts";

export type { PatientSession, StaffSession } from "./db/sessions.ts";

export const PATIENT_COOKIE = "tm_patient";
export const STAFF_COOKIE = "tm_staff";

const hour = 60 * 60 * 1000;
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

/** A hash no password matches in practice, made on first use: the work an unknown email costs. */
let dummyHash: Promise<string> | undefined;

/**
 * A staff login's password check. With no account for the email it still runs one scrypt
 * verification against a dummy hash, so a known and an unknown email take the same work and a
 * stopwatch can't tell which addresses have accounts. True only for an account's right password.
 */
export async function checkStaffPassword(
  password: string,
  stored: string | undefined,
): Promise<boolean> {
  dummyHash ??= hashPassword(randomBytes(32).toString("base64url"));

  const right = await verifyPassword(password, stored ?? (await dummyHash));

  return right && stored !== undefined;
}

/** A sign-in link token for this patient, good for `minutes` (30 for a texted link). */
export async function createPatientLink(
  patientId: string,
  minutes: number = linkMinutes,
): Promise<string> {
  const token = newToken();

  await insertPatientLink(patientId, hashToken(token), linkExpiry(new Date(), minutes));

  return token;
}

/**
 * A texted link for `/start`, made only when `patient/linkRules.ts` admits it (counted in the
 * database, so the cap holds across processes and restarts). No token when none was made.
 */
export async function requestPatientLink(
  request: Omit<LinkRequest, "tokenHash" | "expiresAt">,
): Promise<{ token: string | undefined; text: boolean }> {
  const token = newToken();

  const admitted = await admitPatientLink({
    ...request,
    tokenHash: hashToken(token),
    expiresAt: linkExpiry(new Date()),
  });

  return { token: admitted.create ? token : undefined, text: admitted.text };
}

/** The link behind a token and whether it still signs in. */
export async function openPatientLink(
  token: string,
): Promise<{ state: "good" | "expired"; link: PatientLink } | { state: "unknown" }> {
  const link = await linkByHash(hashToken(token));
  const state = linkState(link, new Date());

  return state === "unknown" || !link ? { state: "unknown" } : { state, link };
}

/**
 * The session cookies' options; `Secure` in production and whenever the request came over HTTPS
 * (`guard/secureCookie.ts`), so a deployment without `NODE_ENV=production` behind TLS still gets it.
 */
function cookieOptions(c: Context) {
  const secure = secureCookie({
    production: process.env.NODE_ENV === "production",
    url: c.req.url,
    forwardedProto: c.req.header("x-forwarded-proto"),
    cfVisitor: c.req.header("cf-visitor"),
  });

  return { httpOnly: true, sameSite: "Lax", path: "/", secure } as const;
}

function setPatientCookie(c: Context, token: string): void {
  setCookie(c, PATIENT_COOKIE, token, { ...cookieOptions(c), maxAge: sessionDays * 24 * 3600 });
}

/** Start a patient session and set its cookie (after a good link). */
export async function startPatientSession(c: Context, patientId: string): Promise<void> {
  const token = newToken();

  await insertPatientSession(patientId, hashToken(token), sessionExpiry(new Date()));
  setPatientCookie(c, token);
}

/** Sign the patient out: the session row goes and the cookie is cleared, signed in or not. */
export async function endPatientSession(c: Context): Promise<void> {
  const token = getCookie(c, PATIENT_COOKIE);

  if (token) await deletePatientSession(hashToken(token));
  deleteCookie(c, PATIENT_COOKIE, { path: "/" });
}

/** Start a staff session and set its cookie. */
export async function startStaffSession(c: Context, staffId: string): Promise<void> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + staffSessionHours * hour);

  await insertStaffSession(staffId, hashToken(token), expiresAt);
  setCookie(c, STAFF_COOKIE, token, { ...cookieOptions(c), maxAge: staffSessionHours * 3600 });
}

export async function endStaffSession(c: Context): Promise<void> {
  const token = getCookie(c, STAFF_COOKIE);

  if (token) await deleteStaffSession(hashToken(token));
  deleteCookie(c, STAFF_COOKIE, { path: "/" });
}

/**
 * The patient whose session the cookie holds. A use over a day after the last renewal pushes the
 * session's end, and the cookie's, 90 days out again. A cookie from before sessions (a link
 * token) finds no session: signed out.
 */
async function currentPatient(c: Context): Promise<PatientSession | undefined> {
  const token = getCookie(c, PATIENT_COOKIE);

  if (!token) return undefined;

  const hash = hashToken(token);
  const row = await patientBySession(hash);
  const now = new Date();

  if (!row || !sessionGood(row, now)) return undefined;

  if (shouldRenew(row, now)) {
    await renewPatientSession(hash, now, sessionExpiry(now));
    setPatientCookie(c, token);
  }

  const { id, clinicId, clinicSlug, name, phone, language } = row;

  return { id, clinicId, clinicSlug, name, phone, language };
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
