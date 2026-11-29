import { useEffect, useRef, useState } from "react";
import { isRefusal, nextPolled, type Polled, type Refusal } from "./poll.ts";
import { useSessionLost } from "./sessionLost.ts";

const refreshMs = 5000;

/**
 * Loads now, then again every 5 s while the page is visible and at once when it becomes visible
 * again, so new bookings and finished reports show up without a reload. A failed refresh
 * (network, server error) keeps what is on screen; `failed` shows only when nothing loaded yet.
 * An answer that refuses the account drops the data at once (`poll.ts`): 401 sends the portal to
 * the sign-in form, 403 and 404 show `failed`. A new `key` starts over. The loader turns a status
 * into its refusal with `refusalOf`.
 */
export function usePoll<T>(
  load: () => Promise<T | Refusal>,
  key: string,
): T | "failed" | undefined {
  const [value, setValue] = useState<Polled<T> | undefined>();
  const lost = useSessionLost();
  // The latest loader, so a new function on each render doesn't restart the polling.
  const loader = useRef(load);

  loader.current = load;

  // Requests in the order they went out, counted for the hook's whole life (a key that comes back,
  // such as the previous week again, keeps counting up): a slow answer that arrives after a newer
  // one is dropped (poll.ts). Another account remounts the page (SignedIn is keyed by it), and
  // `live` drops whatever the old one still had in flight.
  const sent = useRef(0);

  useEffect(() => {
    let live = true;

    async function refresh() {
      sent.current += 1;

      const mine = sent.current;
      let next: T | Refusal;

      try {
        next = await loader.current();
      } catch {
        next = "failed";
      }

      if (live) setValue((previous) => nextPolled(previous, key, next, mine));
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

  const signedOut = value?.key === key && value.data === "signed-out";

  useEffect(() => {
    if (signedOut) lost();
  }, [signedOut, lost]);

  if (value?.key !== key) return undefined;

  if (!isRefusal(value.data)) return value.data;

  return value.data === "signed-out" ? undefined : "failed";
}
