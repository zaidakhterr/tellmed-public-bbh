import type { AppType } from "@tellmed/server";
import { hc } from "hono/client";
import { earlyFetch } from "./early.ts";
import { endsStaffSession } from "./staffSession.ts";

let staffLost: (() => void) | undefined;

/**
 * While the clinic portal is signed in it listens here: any clinic request answered 401 (a write
 * as well as a read) calls `callback` (staffSession.ts). Returns the way to stop listening.
 */
export function onStaffSessionLost(callback: () => void): () => void {
  staffLost = callback;

  return () => {
    if (staffLost === callback) staffLost = undefined;
  };
}

/** Every request of the client: the early answers first (early.ts), then the 401 check. */
const clientFetch: typeof fetch = async (input, init) => {
  const response = await earlyFetch(input, init);

  if (staffLost && endsStaffSession(String(input), response.status)) staffLost();

  return response;
};

/**
 * Typed client: paths, bodies and responses come from apps/server/src/app.ts. Its first GETs
 * may already be on their way (early.ts).
 */
export const api = hc<AppType>("/", { fetch: clientFetch }).api;

/** Every error response from the server is `{ error: string }`. */
export async function failure(response: Response): Promise<Error> {
  const body: { error?: string } = await response.json();

  return new Error(body.error ?? `Request failed (${response.status})`);
}
