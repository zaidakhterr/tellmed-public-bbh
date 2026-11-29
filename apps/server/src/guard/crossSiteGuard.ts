/**
 * The cross-site guard `app.ts` puts in front of every `/api/*` route. The rule is pure
 * (`crossSite.ts`); this file only reads the request and answers a refusal.
 */
import { getCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import { parseOrigin } from "../patient/smsOrigin.ts";
import { refuseCrossSite } from "./crossSite.ts";

/** Refuses a request the browser says another site started (403). */
export const crossSiteGuard = createMiddleware(async (c, next) => {
  const refused = refuseCrossSite({
    method: c.req.method,
    path: c.req.path,
    hasSession: Boolean(getCookie(c, "tm_patient") || getCookie(c, "tm_staff")),
    fetchSite: c.req.header("sec-fetch-site"),
    origin: c.req.header("origin"),
    requestUrl: c.req.url,
    publicOrigin: parseOrigin(process.env.PUBLIC_ORIGIN),
  });

  if (!refused) return next();

  console.warn(`cross-site request refused: ${c.req.method}`);

  return c.json({ error: "cross-site request refused", code: "cross_site" }, 403);
});
