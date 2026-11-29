/** The headers every answer carries, whatever the route. */
export type SecurityHeaders = {
  /** A file is what its type says, never what its bytes look like. */
  "X-Content-Type-Options": string;
  /** No other site may show these pages in a frame (clickjacking). */
  "X-Frame-Options": string;
  /** Another site learns where a visitor came from, never the path (a sign-in link is a path). */
  "Referrer-Policy": string;
  /** Only where the site is reached over HTTPS: the browser is told to stay on it. */
  "Strict-Transport-Security"?: string;
};

/**
 * `production`: the site is reached over HTTPS. The HTTPS rule is for this host alone (no
 * `includeSubDomains`): the domain above it is not ours to decide for.
 */
export function securityHeaders(production: boolean): SecurityHeaders {
  const headers: SecurityHeaders = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  };

  if (production) headers["Strict-Transport-Security"] = "max-age=31536000";

  return headers;
}
