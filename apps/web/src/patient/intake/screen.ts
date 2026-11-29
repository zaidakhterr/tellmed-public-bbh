import { useSyncExternalStore } from "react";

/**
 * The page's theme as the app sets it: the `dark` class on <html>, light
 * otherwise. The effect libraries' own `auto` follows the operating system
 * instead, which would put dark-tuned ink on the light page.
 */
export function useInkTheme(): "dark" | "light" {
  return useSyncExternalStore(watchHtmlClass, () =>
    document.documentElement.classList.contains("dark") ? "dark" : "light",
  );
}

function watchHtmlClass(changed: () => void) {
  const observer = new MutationObserver(changed);

  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

  return () => observer.disconnect();
}

/** False while the tab is hidden, so animated canvases stop drawing. */
export function usePageVisible(): boolean {
  return useSyncExternalStore(watchVisibility, () => document.visibilityState === "visible");
}

function watchVisibility(changed: () => void) {
  document.addEventListener("visibilitychange", changed);

  return () => document.removeEventListener("visibilitychange", changed);
}

/** True while the visitor asks for reduced motion. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(watchReducedMotion, () => reducedMotion().matches);
}

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)");
}

function watchReducedMotion(changed: () => void) {
  const query = reducedMotion();

  query.addEventListener("change", changed);

  return () => query.removeEventListener("change", changed);
}
