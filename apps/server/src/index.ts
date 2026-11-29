/** Node entry: local dev, `pnpm start` and the container image. */
import { existsSync } from "node:fs";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { partnerStatus, postgres } from "@tellmed/partners";
import { Hono } from "hono";
import { app } from "./app.ts";
import { webDist, webIndex } from "./webBuild.ts";

const port = Number(process.env.PORT || 8787);
const hostname = process.env.HOST || "127.0.0.1";

// After `pnpm build` the server also serves the web app, so one port carries everything.
const servesWeb = existsSync(webIndex);

const withWeb = new Hono()
  .route("/", app)
  // The atlas playground (f13-diagram/playground) is built into dist/atlas/playground/ and loads
  // its files relative to that folder, so its address without the slash moves to the one with it.
  .get("/atlas/playground", (c) => {
    const query = new URL(c.req.url).search;

    return c.redirect(`/atlas/playground/${query}`, 308);
  })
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

// A database URL that would skip TLS for a remote host stops the server here, with its reason.
postgres.checkDatabaseTls();

// A whole request, its body included, has a minute to arrive (Node allows 300 s): a client that
// trickles a body can't hold a connection for longer. Answers, streamed ones too, are not timed.
const requestTimeoutMs = 60_000;

const server = {
  fetch: servesWeb ? withWeb.fetch : app.fetch,
  port,
  hostname,
  serverOptions: { requestTimeout: requestTimeoutMs },
};

serve(server, () => {
  console.log(`server on http://${hostname}:${port}`);
  console.table(partnerStatus());
});
