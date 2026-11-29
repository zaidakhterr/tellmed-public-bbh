/**
 * Whether a session cookie gets `Secure`. Always in production (`NODE_ENV=production`, which
 * the image sets). Elsewhere whenever the request reached the server over HTTPS as far as the
 * server can see: its own URL, or the proxy's `X-Forwarded-Proto` / Cloudflare's `CF-Visitor`.
 * A client can forge those headers, but they can only add `Secure`, never take it away, so a
 * forged one costs the forger their own cookie on plain HTTP and nobody else anything. Plain
 * HTTP with no such header (a developer's localhost) keeps the cookie without `Secure`, or the
 * browser would drop it. Pure, so it is tested without a server.
 */
export type CookieTransport = {
  production: boolean;
  url: string;
  forwardedProto: string | undefined;
  cfVisitor: string | undefined;
};

export function secureCookie({ production, url, forwardedProto, cfVisitor }: CookieTransport) {
  if (production) return true;

  if (url.startsWith("https:")) return true;

  // `X-Forwarded-Proto: https, http` after two proxies: the first is the browser's.
  if (forwardedProto?.split(",")[0]?.trim().toLowerCase() === "https") return true;

  // `CF-Visitor: {"scheme":"https"}`.
  return /"scheme"\s*:\s*"https"/i.test(cfVisitor ?? "");
}
