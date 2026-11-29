/**
 * Whether an answer means the staff session is gone: a 401 to any clinic request, a write as
 * well as a read. The two sign-in requests are the exception: their 401 is the answer itself (a
 * wrong password, an unknown demo account). Pure, so it is unit-tested; `api.ts` asks it for every
 * request and the clinic portal, while signed in, listens (`onStaffSessionLost`).
 */
const signIns = new Set(["/api/clinic/login", "/api/clinic/demo-login"]);

export function endsStaffSession(address: string, status: number): boolean {
  if (status !== 401) return false;

  const path = new URL(address, "http://app.invalid").pathname;

  return path.startsWith("/api/clinic/") && !signIns.has(path);
}
