import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/**
 * The playground is served by the app's server under /atlas/playground/, from the web app's
 * build folder. So it builds into apps/web/dist/atlas/playground/, after the web app (whose build
 * empties apps/web/dist); the root `pnpm build` runs the two in that order.
 */
const base = "/atlas/playground/";
const outDir = fileURLToPath(new URL("../../apps/web/dist/atlas/playground", import.meta.url));

/**
 * A Brotli and a gzip copy next to every text file, as the web app's build makes for its own
 * (the server sends the copy the browser accepts). The atlas manifest alone is 2.4 MB.
 */
function precompressed(): Plugin {
  return {
    name: "atlas-playground:precompressed",
    apply: "build",
    closeBundle() {
      for (const name of readdirSync(outDir, { recursive: true, encoding: "utf8" })) {
        if (!/\.(js|css|html|svg|json)$/.test(name)) continue;

        const file = join(outDir, name);
        const content = readFileSync(file);

        if (content.length < 1024) continue;

        writeFileSync(
          `${file}.br`,
          brotliCompressSync(content, {
            params: {
              [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
              [constants.BROTLI_PARAM_SIZE_HINT]: content.length,
            },
          }),
        );
        writeFileSync(`${file}.gz`, gzipSync(content, { level: 9 }));
      }
    },
  };
}

export default defineConfig({
  base,
  plugins: [react(), precompressed()],
  build: { outDir, emptyOutDir: true, target: "es2022" },
  // `pnpm --filter @tellmed/atlas-playground dev` serves it alone at /atlas/playground/.
  server: { port: 5174, strictPort: true, allowedHosts: [".ts.net"] },
});
