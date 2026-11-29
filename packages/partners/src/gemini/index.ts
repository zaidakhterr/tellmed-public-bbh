import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { GoogleGenAI } from "@google/genai";
import { env, lazy } from "../env.ts";

/**
 * Gemini through the Vercel AI SDK. Structured output, classification and
 * decisions live in ../llm and take any model; this file owns what is
 * Gemini-specific: the model ids and the raw Live client.
 */
const provider = lazy(() => createGoogleGenerativeAI({ apiKey: env.gemini().GEMINI_API_KEY }));

export type GeminiTier = "instant" | "fast" | "pro";

/**
 * `fast` for most calls; `pro` when the answer needs real reasoning; `instant`
 * when the first words must arrive in half a second (measured 28 Nov 2026:
 * first text after 0.5 s against 2 s for `fast`).
 */
export function geminiModel(tier: GeminiTier = "fast") {
  const config = env.gemini();

  const ids = {
    instant: config.GEMINI_MODEL_INSTANT,
    fast: config.GEMINI_MODEL,
    pro: config.GEMINI_MODEL_PRO,
  };

  return provider()(ids[tier]);
}

/** Raw Google client, for what the AI SDK does not cover: the Live (realtime audio) API. */
export const genai = lazy(() => new GoogleGenAI({ apiKey: env.gemini().GEMINI_API_KEY }));
