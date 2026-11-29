import {
  type DeepPartial,
  generateText,
  type LanguageModel,
  type ModelMessage,
  Output,
  streamText,
} from "ai";
import { z } from "zod";
import { geminiModel } from "../gemini/index.ts";

/**
 * Model-agnostic building blocks on the Vercel AI SDK. Every helper defaults
 * to Gemini fast and accepts any model, such as `geminiModel("pro")`.
 */
export type { DeepPartial } from "ai";

export type LlmOptions = {
  model?: LanguageModel;
  instructions?: string;
  /** Gemini only. "low" answers soonest; leave unset for the model's default. */
  thinking?: "low" | "medium" | "high";
  /** The call is given up after this long. Default `modelTimeoutMs`. */
  timeoutMs?: number;
};

/**
 * No model call waits longer than this: a turn takes about a second and a report about ten, so
 * a call still open after a minute is hung, and whoever waits on it (a patient's turn holds its
 * intake meanwhile) gets a failure instead.
 */
export const modelTimeoutMs = 60_000;

function settings(options: LlmOptions) {
  return {
    model: options.model ?? geminiModel("fast"),
    instructions: options.instructions,
    abortSignal: AbortSignal.timeout(options.timeoutMs ?? modelTimeoutMs),
    providerOptions: options.thinking
      ? { google: { thinkingConfig: { thinkingLevel: options.thinking } } }
      : undefined,
  };
}

/** Structured output: the model must return JSON matching `schema`, parsed and typed. */
export async function object<Result>(
  schema: z.ZodType<Result>,
  prompt: string | ModelMessage[],
  options: LlmOptions = {},
): Promise<Result> {
  const result = await generateText({
    ...settings(options),
    prompt,
    output: Output.object({ schema }),
  });

  return result.output;
}

/**
 * Structured output while it is written: `partials` yields the object as far as
 * it has arrived (fields in schema order, the last string possibly cut short),
 * and `output` resolves to the parsed whole. Read `partials` to the end, or the
 * output never settles; a failed call throws from both.
 */
export type ObjectStream<Result> = {
  partials: AsyncIterable<DeepPartial<Result>>;
  output: Promise<Result>;
};

export function objectStream<Result>(
  schema: z.ZodType<Result>,
  prompt: string | ModelMessage[],
  options: LlmOptions = {},
): ObjectStream<Result> {
  const failures: unknown[] = [];

  const stream = streamText({
    ...settings(options),
    prompt,
    output: Output.object({ schema }),
    onError: (event) => {
      failures.push(event.error);
    },
  });

  async function* partials() {
    yield* stream.partialOutputStream;

    if (failures.length > 0) throw failures[0];
  }

  const output = Promise.resolve(stream.output);

  // A failed call rejects `output` too; whoever reads only `partials` must not see it unhandled.
  output.catch(() => {});

  return { partials: partials(), output };
}

/** Classification: the model returns exactly one of `labels` and nothing else. */
export async function classify<const Label extends string>(
  labels: readonly Label[],
  prompt: string,
  options: LlmOptions = {},
): Promise<Label> {
  const result = await generateText({
    ...settings(options),
    prompt,
    output: Output.choice({ options: [...labels] }),
  });

  return result.output;
}

export type Decision<Choice extends string> = {
  choice: Choice;
  /** 0 to 1. Treat low values as "ask a human" or "escalate to the pro model". */
  confidence: number;
  reasoning: string;
};

/**
 * Decision: pick one option and say why. The reasoning field comes first in
 * the schema so the model thinks before it commits to a choice.
 */
export async function decide<const Choice extends string>(
  question: string,
  choices: readonly [Choice, ...Choice[]],
  options: LlmOptions = {},
): Promise<Decision<Choice>> {
  const schema = z.object({
    reasoning: z.string().describe("One or two sentences weighing the options"),
    choice: z.enum(choices),
    confidence: z.number().min(0).max(1),
  });

  return object(schema, `${question}\n\nOptions: ${choices.join(", ")}`, {
    instructions: "You make one clear decision from the options given.",
    ...options,
  });
}
