/**
 * Sign-in link tokens never reach the log. The patient's link `/api/patient/link/<token>` is a
 * bearer credential for 24 hours, so a request log line (or an error message that quotes the
 * texted link) shows the path with the token replaced. Pure, so it is tested without a server.
 */
const linkToken = /(\/api\/patient\/link\/)[^\s?#/"']+/g;

export const hiddenToken = "[token]";

export function redactTokens(line: string): string {
  return line.replace(linkToken, `$1${hiddenToken}`);
}

/** The request logger's print function: `hono/logger` passes one formatted line. */
export function printRedacted(line: string, ...rest: string[]): void {
  console.log(redactTokens(line), ...rest.map(redactTokens));
}
