import { env, gradium } from "@tellmed/partners";
import { Hono } from "hono";
import { overLimit } from "../guard/limits.ts";
import { requireEither } from "../session.ts";

/**
 * Voice: the browser talks to Gradium directly over WebSockets (apps/web/src/voice/).
 * This area only hands it a short-lived token and the voice to use per language.
 */
export const voice = new Hono()
  .get("/ping", (c) => c.json({ ok: true }))
  // A token per WebSocket the browser opens, for a signed-in patient or staff member only; the API
  // key never leaves the server.
  // At most `rateLimits.voiceToken` per session (guard/rateLimit.ts), so one session can't use up
  // the key's shared speech capacity.
  .post("/token", requireEither, async (c) => {
    const who = c.var.patient ? `p:${c.var.patient.id}` : `s:${c.var.staff?.id}`;
    const refused = overLimit(c, "voiceToken", who);

    if (refused) return refused;

    const { GRADIUM_VOICE_ID, GRADIUM_VOICE_ID_DE } = env.gradium();
    const token = await gradium.browserToken();

    return c.json({ token, voices: { en: GRADIUM_VOICE_ID, de: GRADIUM_VOICE_ID_DE } });
  });
