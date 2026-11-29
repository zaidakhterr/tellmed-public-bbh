import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";
import { sonnerModule, withoutInsertedStyles } from "./build/sonnerStyles.ts";

/**
 * The screens with a chunk of their own (src/screens.tsx) that a page is opened at directly:
 * the address they answer to and their source file. index.html is the same for every address,
 * so a line of script in it preloads the right chunks, and they arrive with the first script
 * instead of one round trip after it.
 */
const openedAt = [
  { address: "^/c/[^/]+/intake/", source: "src/patient/Intake.tsx" },
  { address: "^/clinic(/|$)", source: "src/clinic/Clinic.tsx" },
];

function preloadByAddress(): Plugin {
  return {
    name: "tellmed:preload-by-address",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html, { bundle }) {
        if (!bundle) return html;

        const chunks = Object.values(bundle).flatMap((file) =>
          file.type === "chunk" ? [file] : [],
        );

        /** A chunk and everything it imports statically, as file names. */
        const withImports = (first: string[]) => {
          const files = new Set(first);

          for (const file of files) {
            for (const chunk of chunks) {
              if (chunk.fileName === file) for (const each of chunk.imports) files.add(each);
            }
          }

          return files;
        };

        // The first script and its imports are in the page already.
        const page = withImports(
          chunks.flatMap((chunk) => (chunk.isEntry ? [chunk.fileName] : [])),
        );

        const routes = openedAt.map(({ address, source }) => {
          const screen = chunks.find((chunk) => chunk.facadeModuleId?.endsWith(`/${source}`));

          if (!screen) throw new Error(`no chunk for ${source}: is it still imported lazily?`);

          const files = [...withImports([screen.fileName])].flatMap((file) =>
            page.has(file) ? [] : [`/${file}`],
          );

          return [address, files];
        });

        const script = `(function(){var p=location.pathname;${JSON.stringify(routes)}.forEach(function(r){if(new RegExp(r[0]).test(p))r[1].forEach(function(h){var l=document.createElement("link");l.rel="modulepreload";l.href=h;document.head.appendChild(l)})})})()`;

        return { html, tags: [{ tag: "script", children: script, injectTo: "head" }] };
      },
    },
  };
}

/**
 * Three scripts instead of twenty. Left alone, the bundler cuts a chunk for every different set
 * of screens that share a module, and a page then waits on a dozen small files, each a round
 * trip of its own. So the modules are sorted by hand:
 *
 * - `app`: everything the first script imports statically (the frame, the call screen and their
 *   libraries). Every page loads it, so a lazy screen takes those modules from it.
 * - `shared`: what more than one lazy screen imports (the body picture with the atlas, the
 *   sheet, the slot card).
 * - the rest stays with the one screen that uses it.
 */
const fewChunks = [
  { name: "app", priority: 2, tags: ["$initial" as const] },
  { name: "shared", priority: 1, minShareCount: 2 },
];

/**
 * No `<style>` element at run time: the server's Content-Security-Policy refuses inline styles.
 * Sonner would add one when it loads; its call is taken out here and `main.tsx` imports the same
 * rules as `sonner/dist/styles.css` (`build/sonnerStyles.ts`). The build fails when sonner's
 * module is never seen, so a move of the file can't bring the `<style>` back unnoticed. The dev
 * server keeps sonner's own `<style>` (its dependencies are pre-bundled and it sends no policy);
 * the same rules twice change nothing.
 */
function sonnerStylesheet(): Plugin {
  let seen = false;

  return {
    name: "tellmed:sonner-stylesheet",
    apply: "build",
    transform(code, id) {
      if (!sonnerModule.test(id)) return null;

      seen = true;

      return { code: withoutInsertedStyles(code), map: null };
    },
    buildEnd(error) {
      if (!error && !seen)
        throw new Error("sonner's module was not transformed; see build/sonnerStyles.ts");
    },
  };
}

/**
 * Writes a Brotli and a gzip copy next to every text file of the build. The server sends the
 * copy the browser accepts (`precompressed` in apps/server/src/index.ts), so the app is small on
 * the wire with or without a compressing proxy in front, at no cost per request.
 */
function precompressed(): Plugin {
  let dist = "";

  return {
    name: "tellmed:precompressed",
    apply: "build",
    configResolved(config) {
      dist = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      for (const name of readdirSync(dist, { recursive: true, encoding: "utf8" })) {
        if (!/\.(js|css|html|svg|json|webmanifest)$/.test(name)) continue;

        const file = join(dist, name);
        const content = readFileSync(file);

        // Under a kilobyte the saving is less than a packet.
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

/** `DEV_ALLOWED_HOSTS` as Vite's list; empty or unset leaves Vite's own default (localhost). */
function devAllowedHosts(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((host) => host.trim())
    .filter(Boolean);
}

export default defineConfig(({ mode }) => {
  // PORT and WEB_PORT come from the root .env, the same file the server reads.
  const env = loadEnv(mode, "../..", "");
  const server = { target: `http://127.0.0.1:${env.PORT || 8787}` };

  return {
    plugins: [react(), tailwindcss(), sonnerStylesheet(), preloadByAddress(), precompressed()],
    build: { rolldownOptions: { output: { codeSplitting: { groups: fewChunks } } } },
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    server: {
      port: Number(env.WEB_PORT || 5173),
      // Fail when the port is taken instead of moving to the next one.
      strictPort: true,
      // Hosts beyond localhost the dev server answers, from `DEV_ALLOWED_HOSTS` (comma separated;
      // a leading dot allows a domain's subdomains). Unset: Vite's default, localhost only.
      allowedHosts: devAllowedHosts(env.DEV_ALLOWED_HOSTS),
      proxy: { "/api": server },
    },
  };
});
