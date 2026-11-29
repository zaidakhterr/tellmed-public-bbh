/**
 * How the app's database connection uses TLS, decided from the URL and two
 * switches. Pure: the caller reads the env and any certificate file.
 *
 * - A local database gets what its URL asks for, plain by default. Local means
 *   every host postgres.js could connect to is this machine (localhost,
 *   127.0.0.1, ::1) or a unix socket: the URL's hosts, or, as postgres.js 4
 *   reads them, the `host` parameter in their place (the last one, a comma
 *   list), or `PGHOST` when the URL names none. libpq's `hostaddr` (which
 *   postgres.js ignores) counts too. One remote host makes the whole URL remote.
 * - Any other host always gets TLS: a mode that may send plain text
 *   (`disable`, `allow`, `prefer`) is refused. With DATABASE_CA_CERT set it is
 *   verified, chain and host name, whatever the URL's sslmode says; so is
 *   `sslmode=verify-ca` or `verify-full` (on Node's public roots without a CA),
 *   and so is every remote database in production (`NODE_ENV=production`): on
 *   Node's public roots without a CA, so a database signed by a private CA
 *   fails to connect until DATABASE_CA_CERT names it. Outside production it is
 *   otherwise encrypted without checking the server, with a warning.
 * - `DATABASE_TLS_INSECURE=true` is the one way round that for a remote host,
 *   outside production only: encrypted without checking the server (or plain
 *   for `sslmode=disable`), with a warning. In production it is refused, so a
 *   production server never talks to an unverified remote database.
 */

/** What postgres.js takes as `ssl`: false is plain text, the object goes to `tls.connect`. */
export type TlsSetting =
  | false
  | "require"
  | "prefer"
  | "allow"
  | { rejectUnauthorized: true; ca?: string };

export type TlsPlan =
  | {
      ok: true;
      /** The URL without the TLS parameters, which the plan has taken over. */
      url: string;
      ssl: TlsSetting;
      /** One line for the start-up log. */
      describe: string;
      warning?: string;
    }
  | { ok: false; error: string };

export type TlsInput = {
  /** DATABASE_URL. */
  url: string;
  /** The CA certificate(s) as PEM text, already read from DATABASE_CA_CERT or the URL's sslrootcert. */
  ca?: string;
  /** DATABASE_TLS_INSECURE. */
  insecure?: string;
  /** PGHOST, which postgres.js uses when the URL names no host. */
  pgHost?: string;
  /** `NODE_ENV === "production"`: a remote database is then always verified. */
  production?: boolean;
};

const localHosts = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/** Parameters the plan reads and removes, so postgres.js never acts on them itself. */
const tlsParams = ["sslmode", "ssl", "sslrootcert"];

const modes = new Set(["disable", "allow", "prefer", "require", "verify-ca", "verify-full"]);

/** Only an exact "true" turns verification off: a typo keeps it on. */
export function insecureOn(value?: string): boolean {
  return value?.trim() === "true";
}

/** A comma list of hosts, each `host`, `host:port` or `[v6]:port`, as postgres.js splits it. */
function splitHosts(list: string): string[] {
  return list
    .split(",")
    .filter(Boolean)
    .map(
      (entry) =>
        (/^\[([^\]]*)\](?::\d*)?$/.exec(entry) ?? /^([^:]*)(?::\d*)?$/.exec(entry))?.[1] ?? entry,
    );
}

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/**
 * Every host postgres.js 4 could connect to for `raw` (read from its `parseOptions`): the last
 * `host` parameter when there is one, else the URL's own hosts, else PGHOST, else localhost.
 * Plus any `hostaddr`, which libpq would use. The authority is cut out by hand as postgres.js
 * does, because a multi-host URL is no WHATWG URL.
 */
export function driverHosts(raw: string, pgHost?: string): string[] {
  const rest = raw.slice(raw.indexOf("://") + 3);
  const end = rest.search(/[/?]/);
  const authority = end === -1 ? rest : rest.slice(0, end);
  const hostPart = authority.slice(authority.lastIndexOf("@") + 1);
  const params = new URL(`postgres://x${end === -1 ? "" : rest.slice(end)}`).searchParams;
  const given = params.getAll("host").at(-1);
  const fromUrl = splitHosts(hostPart).map(decoded);

  const hosts = given
    ? splitHosts(given)
    : fromUrl.some(Boolean)
      ? fromUrl
      : splitHosts(pgHost?.trim() || "localhost");

  return [...hosts, ...params.getAll("hostaddr").flatMap(splitHosts)];
}

/** A unix socket, or a host on this machine. */
export function isLocalHost(host: string): boolean {
  return host.startsWith("/") || localHosts.has(host.toLowerCase());
}

/** Every host the driver could use is this machine or a unix socket. */
export function isLocal(raw: string, pgHost?: string): boolean {
  return driverHosts(raw, pgHost).every(isLocalHost);
}

/** `sslmode`, or postgres.js's own `ssl`, lower-cased; undefined when neither is there. */
function askedMode(url: URL): string | undefined {
  const mode = url.searchParams.get("sslmode") ?? url.searchParams.get("ssl");
  const lower = mode?.trim().toLowerCase();

  if (lower === "false") return "disable";

  if (lower === "true") return "require";

  return lower || undefined;
}

export function tlsPlan(input: TlsInput): TlsPlan {
  let url: URL;

  try {
    url = new URL(input.url);
  } catch {
    // Never echo the URL: it holds the password.
    return { ok: false, error: "DATABASE_URL is not a valid URL" };
  }

  const mode = askedMode(url);

  if (mode !== undefined && !modes.has(mode))
    return { ok: false, error: `DATABASE_URL has an unknown sslmode "${mode}"` };

  for (const param of tlsParams) url.searchParams.delete(param);

  const href = url.href;
  const local = isLocal(input.url, input.pgHost);

  const verify: TlsSetting = input.ca
    ? { rejectUnauthorized: true, ca: input.ca }
    : { rejectUnauthorized: true };

  const trust = input.ca ? "DATABASE_CA_CERT" : "Node's public roots";

  if (local) {
    if (mode === undefined || mode === "disable")
      return { ok: true, url: href, ssl: false, describe: "local database, plain" };

    if (mode === "verify-ca" || mode === "verify-full")
      return { ok: true, url: href, ssl: verify, describe: `local database, verified (${trust})` };

    const asked: TlsSetting = mode === "prefer" || mode === "allow" ? mode : "require";

    return { ok: true, url: href, ssl: asked, describe: `local database, sslmode=${asked}` };
  }

  if (insecureOn(input.insecure)) {
    if (input.production)
      return {
        ok: false,
        error:
          "DATABASE_TLS_INSECURE=true is not accepted in production: set DATABASE_CA_CERT to the CA the database is signed with",
      };

    if (mode === "disable")
      return {
        ok: true,
        url: href,
        ssl: false,
        describe: "remote database, plain",
        warning:
          "DATABASE_TLS_INSECURE=true and sslmode=disable: database traffic goes unencrypted",
      };

    return {
      ok: true,
      url: href,
      ssl: "require",
      describe: "remote database, encrypted, server not verified",
      warning:
        "DATABASE_TLS_INSECURE=true: the database server's certificate is not checked, so anyone on the path can pose as it",
    };
  }

  if (mode === "disable" || mode === "allow" || mode === "prefer")
    return {
      ok: false,
      error: `DATABASE_URL asks for sslmode=${mode}, which can talk to a remote database without TLS. Use sslmode=require or verify-full (or none), or set DATABASE_TLS_INSECURE=true to accept it.`,
    };

  if (input.ca || mode === "verify-ca" || mode === "verify-full")
    return { ok: true, url: href, ssl: verify, describe: `remote database, verified (${trust})` };

  if (input.production)
    return {
      ok: true,
      url: href,
      ssl: verify,
      describe:
        "remote database, verified (Node's public roots: a database signed by its own CA needs DATABASE_CA_CERT)",
    };

  return {
    ok: true,
    url: href,
    ssl: "require",
    describe: "remote database, encrypted, server not verified",
    warning:
      "the database server's certificate is not checked: set DATABASE_CA_CERT to the CA it is signed with",
  };
}

/**
 * The certificate blocks of a PEM text, each rewrapped at 64 columns. Accepts
 * the file as downloaded, the same text on one line (`docker --env-file` takes
 * no line breaks) and `\n` written as two characters. Undefined when no block
 * is there.
 */
export function pemCertificates(text: string): string | undefined {
  const flat = text.replaceAll("\\n", "\n");

  const blocks = [
    ...flat.matchAll(/-----BEGIN CERTIFICATE-----([\sA-Za-z0-9+/=]*?)-----END CERTIFICATE-----/g),
  ];

  if (blocks.length === 0) return undefined;

  return blocks
    .map((block) => {
      const body = (block[1] ?? "").replaceAll(/\s/g, "");
      const lines = body.match(/.{1,64}/g) ?? [];

      return ["-----BEGIN CERTIFICATE-----", ...lines, "-----END CERTIFICATE-----"].join("\n");
    })
    .join("\n")
    .concat("\n");
}

/**
 * Where the CA comes from: DATABASE_CA_CERT (PEM text or a file path), else the
 * URL's `sslrootcert` (a path, as the provider's console writes it; `system`
 * means Node's roots). `read` reads a file.
 */
export function caText(
  options: { caCert?: string; url: string },
  read: (path: string) => string,
): { ok: true; ca?: string } | { ok: false; error: string } {
  let rootCert: string | null = null;

  try {
    rootCert = new URL(options.url).searchParams.get("sslrootcert");
  } catch {
    rootCert = null;
  }

  const fromUrl = rootCert && rootCert !== "system" ? rootCert : undefined;
  const source = options.caCert?.trim() || fromUrl;
  const name = options.caCert?.trim() ? "DATABASE_CA_CERT" : "sslrootcert";

  if (!source) return { ok: true };

  let text = source;

  if (!source.includes("-----BEGIN")) {
    try {
      text = read(source);
    } catch {
      return { ok: false, error: `${name} names a file that can't be read` };
    }
  }

  const ca = pemCertificates(text);

  if (!ca) return { ok: false, error: `${name} holds no PEM certificate` };

  return { ok: true, ca };
}

/**
 * The plan from the env as read: the CA (`caText`), then `tlsPlan`. With
 * DATABASE_TLS_INSECURE=true the CA is not read at all, so a broken
 * DATABASE_CA_CERT can't block the way back.
 */
export function planFromEnv(
  vars: {
    DATABASE_URL: string;
    DATABASE_CA_CERT?: string;
    DATABASE_TLS_INSECURE?: string;
    PGHOST?: string;
    NODE_ENV?: string;
  },
  read: (path: string) => string,
): TlsPlan {
  const insecure = vars.DATABASE_TLS_INSECURE;

  const base = {
    url: vars.DATABASE_URL,
    insecure,
    pgHost: vars.PGHOST,
    production: vars.NODE_ENV === "production",
  };

  if (insecureOn(insecure)) return tlsPlan(base);

  const ca = caText({ caCert: vars.DATABASE_CA_CERT, url: vars.DATABASE_URL }, read);

  if (!ca.ok) return ca;

  return tlsPlan({ ...base, ca: ca.ca });
}
