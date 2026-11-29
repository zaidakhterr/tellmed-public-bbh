import type { AppType } from "@tellmed/server";
import { hc } from "hono/client";
import { earlyFetch } from "./early.ts";

/**
 * Typed client: paths, bodies and responses come from apps/server/src/app.ts. Its first GETs
 * may already be on their way (early.ts).
 */
export const api = hc<AppType>("/", { fetch: earlyFetch }).api;

/** Every error response from the server is `{ error: string }`. */
export async function failure(response: Response): Promise<Error> {
  const body: { error?: string } = await response.json();

  return new Error(body.error ?? `Request failed (${response.status})`);
}
