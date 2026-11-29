/** Node entry: local dev, `pnpm start` and the container image. */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { partnerStatus } from "@tellmed/partners";
import { Hono } from "hono";
import { app } from "./app.ts";

const port = Number(process.env.PORT || 8787);
const hostname = process.env.HOST || "127.0.0.1";

// After `pnpm build` the server also serves the web app, so one port carries everything.
const webDist = fileURLToPath(new URL("../../web/dist", import.meta.url));
const webIndex = join(webDist, "index.html");
const servesWeb = existsSync(webIndex);

const withWeb = new Hono()
  .route("/", app)
  .use(
    "*",
    serveStatic({
      root: webDist,
      // The build leaves a .br and a .gz next to each text file (apps/web/vite.config.ts).
      precompressed: true,
      onFound: (path, c) => {
        // Vite puts a content hash in every file name under assets/; the rest may change.
        c.header(
          "Cache-Control",
          path.includes("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
        );
      },
    }),
  )
  // A file under assets/ that is not there is an older build's chunk: a 404, never the page.
  .get("/assets/*", (c) => c.notFound())
  // Every other non-API path is a route of the web app's router, so it gets index.html.
  .get("*", (c, next) => {
    if (c.req.path.startsWith("/api/")) return next();

    c.header("Cache-Control", "no-cache");

    return serveStatic({ path: webIndex, precompressed: true })(c, next);
  });

console.log(
  servesWeb ? "web app from apps/web/dist" : "no web build: API only (pnpm build adds it)",
);

serve({ fetch: servesWeb ? withWeb.fetch : app.fetch, port, hostname }, () => {
  console.log(`server on http://${hostname}:${port}`);
  console.table(partnerStatus());
});
