/**
 * The cross-site request guard (CSRF). A browser sends the session cookies (`tm_patient`,
 * `tm_staff`) with a request another site starts, so the API refuses what the browser itself
 * says came from elsewhere. Pure, so the table test covers every case without a server.
 *
 * - `Sec-Fetch-Site: cross-site` is refused on any request that carries a session cookie, and on
 *   any write (POST, PUT, PATCH, DELETE) with or without one.
 * - A write whose `Origin` is not the app's own is refused. The app's own origin is
 *   `PUBLIC_ORIGIN`, or any origin on the host the request reached (`Host`, which a page on
 *   another site cannot set). Host and port only: behind Cloudflare or `tailscale serve` the
 *   server sees `http://` while the browser's `Origin` says `https://`.
 * - No `Sec-Fetch-Site` and no `Origin` (curl, scripts, old browsers) pass.
 * - `GET /api/patient/link/*` is never refused: the texted link is opened from a message app or
 *   webmail, a cross-site tap by nature.
 */

export type CrossSiteRequest = {
  method: string;
  path: string;
  /** The request carries `tm_patient` or `tm_staff`. */
  hasSession: boolean;
  /** The `Sec-Fetch-Site` header, if any. */
  fetchSite: string | undefined;
  /** The `Origin` header, if any. */
  origin: string | undefined;
  /** The URL the request reached the server at. */
  requestUrl: string;
  /** `PUBLIC_ORIGIN`, already parsed as an origin (or undefined). */
  publicOrigin: string | undefined;
};

const writes = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** The sign-in link, the one address a tap from another site must reach. */
export function isSignInLink(method: string, path: string): boolean {
  return method === "GET" && path.startsWith("/api/patient/link/");
}

/** The `Origin` header names this app: `PUBLIC_ORIGIN`, or the host the request reached. */
export function isOwnOrigin(origin: string, requestUrl: string, publicOrigin?: string): boolean {
  if (publicOrigin && origin === publicOrigin) return true;

  if (!URL.canParse(origin)) return false;

  const from = new URL(origin);

  if (!["http:", "https:"].includes(from.protocol)) return false;

  return from.host === new URL(requestUrl).host;
}

/** True when the request must be refused as cross-site. */
export function refuseCrossSite(request: CrossSiteRequest): boolean {
  const method = request.method.toUpperCase();

  if (isSignInLink(method, request.path)) return false;

  const write = writes.has(method);

  if (!write && !request.hasSession) return false;

  if (request.fetchSite?.trim().toLowerCase() === "cross-site") return true;

  if (!write || request.origin === undefined) return false;

  return !isOwnOrigin(request.origin, request.requestUrl, request.publicOrigin);
}
