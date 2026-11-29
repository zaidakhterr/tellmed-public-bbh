import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** Where `pnpm build` leaves the web app; the server serves it from there when it exists. */
export const webDist = fileURLToPath(new URL("../../web/dist", import.meta.url));
export const webIndex = join(webDist, "index.html");

/** The built index.html, read once at start; empty without a build (API only). */
export function builtIndexHtml(): string {
  return existsSync(webIndex) ? readFileSync(webIndex, "utf8") : "";
}
