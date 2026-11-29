import { useSyncExternalStore } from "react";

/**
 * Whether the screen is at least Tailwind's `md` (768 px), where the sidebar shows; another
 * query asks for something else (the calendar's whole week needs more room).
 */
export function useWide(query = "(min-width: 768px)"): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);

      list.addEventListener("change", onChange);

      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
  );
}
