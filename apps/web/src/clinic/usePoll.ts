import { useEffect, useRef, useState } from "react";

const refreshMs = 5000;

/**
 * Loads now, then again every 5 s while the page is visible and at once when it becomes visible
 * again, so new bookings and finished reports show up without a reload. A failed refresh keeps
 * what is on screen; `failed` shows only when nothing loaded yet. A new `key` starts over.
 */
export function usePoll<T>(
  load: () => Promise<T | "failed">,
  key: string,
): T | "failed" | undefined {
  const [value, setValue] = useState<{ key: string; data: T | "failed" } | undefined>();
  // The latest loader, so a new function on each render doesn't restart the polling.
  const loader = useRef(load);

  loader.current = load;

  useEffect(() => {
    let live = true;

    async function refresh() {
      try {
        const next = await loader.current();

        if (live) {
          setValue((previous) =>
            next === "failed" && previous?.key === key && previous.data !== "failed"
              ? previous
              : { key, data: next },
          );
        }
      } catch {
        if (live)
          setValue((previous) => (previous?.key === key ? previous : { key, data: "failed" }));
      }
    }

    function onVisible() {
      if (document.visibilityState === "visible") void refresh();
    }

    void refresh();

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, refreshMs);

    document.addEventListener("visibilitychange", onVisible);

    return () => {
      live = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [key]);

  return value?.key === key ? value.data : undefined;
}
