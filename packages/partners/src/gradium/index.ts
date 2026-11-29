import { GradiumClient } from "@gradium/sdk";
import { env, lazy } from "../env.ts";

/** Full client: TTS, STT and speech-to-speech, buffered, streaming or realtime. */
export const gradium = lazy(
  () =>
    new GradiumClient({
      apiKey: env.gradium().GRADIUM_API_KEY,
      // Always call the global fetch, never a detached copy of it.
      fetch: (input, init) => fetch(input, init),
    }),
);

/** Short-lived token so the browser can open Gradium WebSockets without the API key. */
export async function browserToken(): Promise<string> {
  return (await gradium().tempToken()).token;
}

export async function creditsLeft(): Promise<number | undefined> {
  return (await gradium().credits()).remaining;
}
