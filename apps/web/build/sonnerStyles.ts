/**
 * Sonner (the toasts) puts its stylesheet into a `<style>` element when its module loads, which
 * the server's Content-Security-Policy (`style-src 'self'`, no inline styles) refuses. The build
 * takes that call out of sonner's module and `main.tsx` loads the same rules from the file sonner
 * ships, `sonner/dist/styles.css`, so they arrive in the app's own stylesheet.
 */

/** Sonner's ES module, the one Vite resolves `sonner` to. */
export const sonnerModule = /\/sonner\/dist\/index\.mjs$/;

/** The call at the top level of that module: `__insertCSS("…")` with its CSS as one string. */
const insertCall = /^__insertCSS\("(?:[^"\\]|\\.)*"\);?[ \t]*$/gm;

/**
 * Sonner's module without its `__insertCSS("…")` call. Throws unless there is exactly one, so a
 * sonner release that injects its styles another way fails the build instead of the page.
 */
export function withoutInsertedStyles(code: string): string {
  const calls = code.match(insertCall)?.length ?? 0;

  if (calls !== 1) {
    throw new Error(
      `sonner: expected one __insertCSS("…") call to take out, found ${calls}; see apps/web/build/sonnerStyles.ts`,
    );
  }

  return code.replace(insertCall, "");
}
