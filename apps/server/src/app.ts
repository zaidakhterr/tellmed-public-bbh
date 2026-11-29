import { partnerStatus } from "@tellmed/partners";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { logger } from "hono/logger";
import { inlineScriptHashes } from "./csp.ts";
import { errorAnswer, errorLogLine } from "./errorAnswer.ts";
import { crossSiteGuard } from "./guard/crossSiteGuard.ts";
import { addressLimits } from "./guard/limits.ts";
import { printRedacted } from "./logRedact.ts";
import { booking } from "./routes/booking.ts";
import { clinic } from "./routes/clinic.ts";
import { intake } from "./routes/intake.ts";
import { patient } from "./routes/patient.ts";
import { pins } from "./routes/pins.ts";
import { voice } from "./routes/voice.ts";
import { securityHeaders } from "./securityHeaders.ts";
import { builtIndexHtml } from "./webBuild.ts";

// The policy allows the inline scripts of the index.html this server serves, by hash.
const sent = Object.entries(
  securityHeaders(process.env.NODE_ENV === "production", inlineScriptHashes(builtIndexHtml())),
);

/** The largest request body the API reads. */
export const maxBodyBytes = 1024 * 1024;

const tooLarge = { error: "request too large", code: "too_large" } as const;

/**
 * One chained expression, so `AppType` carries every path and payload to the
 * web client (see apps/web/src/api.ts). Each area adds its routes to its own
 * chain in routes/<area>.ts; nothing here changes when an area grows.
 */
export const app = new Hono()
  // The request log, with sign-in link tokens hidden (`logRedact.ts`).
  .use(logger(printRedacted))
  // On every answer, the web app's files included (index.ts mounts this chain first).
  .use(async (c, next) => {
    await next();

    for (const [name, value] of sent) c.header(name, value);

    // Patient and clinic data is never kept in a browser's cache (Back after Sign out). A route
    // that names its own (the streamed turn's `no-transform`) keeps it.
    if (c.req.path.startsWith("/api/") && !c.res.headers.has("Cache-Control")) {
      c.header("Cache-Control", "no-store");
    }
  })
  // Requests another site's page starts are refused (guard/crossSite.ts), then the limits per
  // address (guard/rateLimit.ts, by method and path), then the body limit, so a refused
  // oversized request still counts against its address. All before any route, so a refusal
  // costs no database call.
  .use("/api/*", crossSiteGuard)
  .use("/api/*", addressLimits)
  // The largest real body is a full set of body marks, about 400 KB; a bigger one is refused
  // before it is read whole.
  .use("/api/*", bodyLimit({ maxSize: maxBodyBytes, onError: (c) => c.json(tooLarge, 413) }))
  .get("/api/health", (c) => c.json({ ok: true, partners: partnerStatus() }))
  .route("/api/patient", patient)
  .route("/api/intake", intake)
  .route("/api/voice", voice)
  .route("/api/pins", pins)
  .route("/api/booking", booking)
  .route("/api/clinic", clinic)
  // The log gets one line without the error's message (`errorLogLine`: a database or model
  // error can quote patient words or a key); the client gets `errorAnswer`'s words.
  .onError((error, c) => {
    const answer = errorAnswer(error);

    if (answer.status >= 500) console.error(errorLogLine(c.req.method, c.req.routePath, error));

    return c.json(answer.body, answer.status);
  });

export type AppType = typeof app;
