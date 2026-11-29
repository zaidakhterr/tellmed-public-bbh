/**
 * Log lines of the conversation carry ids, stages, question keys, timings and
 * error classes, never the patient's words. A model error's message or body
 * can quote the prompt (the transcript), so only its class is logged.
 */

/** The class of a caught error, for a log line: `AI_APICallError`, `PostgresError`, … */
export function errorClass(error: Error | undefined): string {
  return error?.name || "Error";
}

/** A key the model wrote, for a log line: one of `known`, else "other" (it is model output). */
export function knownKey(key: string, known: readonly string[]): string {
  return known.includes(key) ? key : "other";
}
