import { createHash } from "node:crypto";

/**
 * Every `<script>` in the page without a `src`, as a CSP source: `'sha256-…'` of the exact text
 * between its tags. The built index.html has two (the early requests and the chunk preloads,
 * whose text changes with every build), so the server reads them from the build it serves.
 */
export function inlineScriptHashes(html: string): string[] {
  const hashes: string[] = [];

  for (const match of html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi)) {
    const [, attributes = "", body = ""] = match;

    if (/\ssrc\s*=/i.test(attributes)) continue;

    hashes.push(`'sha256-${createHash("sha256").update(body, "utf8").digest("base64")}'`);
  }

  return hashes;
}

/**
 * The Content-Security-Policy of every answer. What each allowance is for:
 *
 * - `script-src`: the app's own files, the inline scripts of index.html by hash, and `blob:` for
 *   the microphone's capture worklet, which `voice/engine.ts` loads from a Blob URL (a worklet
 *   module is checked against `script-src`). No `'unsafe-inline'`, no eval, no WebAssembly.
 * - `style-src 'self'`: stylesheets from this origin only; no `<style>` element and no `style`
 *   attribute in markup. Sonner's own `<style>` is taken out at build and its rules come as a file
 *   (`apps/web/build/sonnerStyles.ts`). React and Base UI set positions and sizes through the
 *   element's style object, which the policy doesn't cover. The body pictures carry no `style`.
 * - `connect-src`: the API (same origin) and Gradium's realtime speech, which the browser opens
 *   itself as `wss://api.gradium.ai/api/speech/{asr,tts}` with a temporary token.
 * - Images, fonts (Geist, built into `assets/`) and the manifest come from this origin only.
 */
export function contentSecurityPolicy(scriptHashes: readonly string[]): string {
  const directives: [string, ...string[]][] = [
    ["default-src", "'self'"],
    ["script-src", "'self'", ...scriptHashes, "blob:"],
    ["style-src", "'self'"],
    ["img-src", "'self'"],
    ["font-src", "'self'"],
    ["connect-src", "'self'", "wss://api.gradium.ai"],
    ["object-src", "'none'"],
    ["base-uri", "'self'"],
    ["form-action", "'self'"],
    ["frame-ancestors", "'none'"],
  ];

  return directives.map((sources) => sources.join(" ")).join("; ");
}
