/**
 * The first screen's requests, started by the script in index.html before the app's own script
 * has arrived, so they travel alongside it instead of after it. The API client asks here first
 * (api.ts).
 *
 * An answer stands in for a request only while nothing can have changed: each is used once,
 * none after `freshMs`, and none once the page has sent anything but a GET (signing in or out
 * changes what the same address answers).
 */
declare global {
  interface Window {
    tellmedEarly?: Map<string, Promise<Response>>;
  }
}

const freshMs = 10_000;

export const earlyFetch: typeof fetch = (input, init) => {
  const early = window.tellmedEarly;

  if (!early?.size) return fetch(input, init);

  if ((init?.method ?? "GET") !== "GET" || performance.now() > freshMs) {
    early.clear();

    return fetch(input, init);
  }

  const address = String(input);
  const started = early.get(address);

  if (!started) return fetch(input, init);
  early.delete(address);

  // The early request failed (no network at that moment): ask again in the usual way.
  return started.catch(() => fetch(input, init));
};
