/**
 * Where the texted sign-in link points. The link carries a sign-in token, so its origin never
 * comes from the request's own headers (an `Origin` header is the caller's to choose). It is
 * `PUBLIC_ORIGIN`, the app's public address; without it, a development server uses the address
 * the request reached, and a production server sends no text at all. Pure, so it is tested
 * without a server.
 */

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

  if (configured) return configured;

  if (input.production) return undefined;

  return new URL(input.requestUrl).origin;
}
