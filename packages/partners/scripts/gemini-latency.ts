/**
 * Time to first text and to the full reply for each Gemini model.
 * Run: node --env-file=.env packages/partners/scripts/gemini-latency.ts
 */
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { streamText } from "ai";

const google = createGoogleGenerativeAI({ apiKey: process.env.GEMINI_API_KEY });

const candidates: [string, "low" | "minimal" | undefined][] = [
  ["gemini-3.8-flash", "low"],
  ["gemini-3.5-flash", "minimal"],
  ["gemini-3.5-flash-lite", "minimal"],
  ["gemini-3.5-flash-lite", undefined],
  ["gemini-3.1-flash-lite", "minimal"],
];

const prompt =
  "Script a 4-scene lesson on how vaccines work. For each scene give a picture request and two spoken sentences.";

for (const [model, thinking] of candidates) {
  for (const round of [1, 2]) {
    const started = performance.now();
    let first = 0;
    let failed = "";

    const result = streamText({
      model: google(model),
      prompt,
      providerOptions: thinking ? { google: { thinkingConfig: { thinkingLevel: thinking } } } : {},
      onError: (event) => {
        failed = String(event.error).slice(0, 120);
      },
    });

    let characters = 0;

    for await (const chunk of result.textStream) {
      first ||= performance.now() - started;
      characters += chunk.length;
    }

    const total = performance.now() - started;

    console.log(
      `${model} thinking=${thinking ?? "default"} round ${round}: first ${Math.round(first)} ms, done ${Math.round(total)} ms, ${characters} chars ${failed}`,
    );
  }
}
