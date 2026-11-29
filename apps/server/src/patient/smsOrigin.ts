/**
 * Where the texted sign-in link points. The link carries a sign-in token, so its origin never
 * comes from the request's own headers (an `Origin` header is the caller's to choose). It is
 * `PUBLIC_ORIGIN`, the app's public address, which in production must be `https:` (an `http:` one
 * there counts as unset: the token would cross the network in plain text). Without it, a
 * development server uses the address the request reached only when that is this machine
 * (`localhost`, `127.0.0.1`, `[::1]`): any other host name came from the caller's `Host` header.
 * Otherwise no text is sent at all. Pure, so it is tested without a server.
 */

const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** `value` as an http(s) origin (`https://host[:port]`, nothing after it), or undefined. */
export function parseOrigin(value: string | undefined): string | undefined {
  const trimmed = value?.trim();

  if (!trimmed || !URL.canParse(trimmed)) return undefined;

  const url = new URL(trimmed);
  const plain = url.username === "" && url.password === "" && url.search === "" && url.hash === "";

  if (!["http:", "https:"].includes(url.protocol) || !plain || url.pathname !== "/") {
    return undefined;
  }

  return url.origin;
}

export type SmsOriginInput = {
  /** `PUBLIC_ORIGIN` as set. */
  publicOrigin: string | undefined;
  /** `NODE_ENV === "production"`. */
  production: boolean;
  /** The URL the request reached the server at (not a client header). */
  requestUrl: string;
};

/** The texted link's origin, or undefined when no text may be sent. */
export function smsOrigin(input: SmsOriginInput): string | undefined {
  const configured = parseOrigin(input.publicOrigin);

  if (configured && (!input.production || configured.startsWith("https:"))) return configured;

  if (input.production) return undefined;

  const reached = new URL(input.requestUrl);

  return loopback.has(reached.hostname.toLowerCase()) ? reached.origin : undefined;
}
