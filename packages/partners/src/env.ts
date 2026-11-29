import { z } from "zod";

/**
 * One schema per partner. Nothing is read at import time: a partner's env is
 * parsed the first time its client is used, so the app boots with no keys.
 */
const optional = z.string().trim().min(1).optional();
const required = z.string().trim().min(1);

/** Zen's own reading of a switch: "true", "1", "yes", "y" or "on". */
function switchedOn(value?: string): boolean {
  return ["true", "1", "yes", "y", "on"].includes(value?.toLowerCase() ?? "");
}

/**
 * Zen runs when `AIKIDO_BLOCK` (or `AIKIDO_BLOCKING`) is on or `AIKIDO_TOKEN`
 * is set, unless `AIKIDO_DISABLE` is on: the same rule as the firewall's own
 * start-up check, so the health row says whether it actually runs.
 */
const aikido = z
  .object({
    AIKIDO_TOKEN: optional,
    AIKIDO_BLOCK: optional,
    AIKIDO_BLOCKING: optional,
    AIKIDO_DISABLE: optional,
  })
  .refine(
    (vars) =>
      !switchedOn(vars.AIKIDO_DISABLE) &&
      (Boolean(vars.AIKIDO_TOKEN) ||
        switchedOn(vars.AIKIDO_BLOCK) ||
        switchedOn(vars.AIKIDO_BLOCKING)),
    { message: "Zen is off: set AIKIDO_BLOCK=true or AIKIDO_TOKEN" },
  );

export const schemas = {
  gemini: z.object({
    GEMINI_API_KEY: required,
    GEMINI_MODEL: optional.default("gemini-3.8-flash"),
    GEMINI_MODEL_INSTANT: optional.default("gemini-3.5-flash-lite"),
    GEMINI_MODEL_PRO: optional.default("gemini-4-carbon"),
  }),
  gradium: z.object({
    GRADIUM_API_KEY: required,
    GRADIUM_VOICE_ID: optional.default("YTpq7expH9539ERJ"),
    GRADIUM_VOICE_ID_DE: optional.default("2A2fFf8SkDEJ8nzx"),
  }),
  vonage: z.object({
    VONAGE_API_KEY: required,
    VONAGE_API_SECRET: required,
    VONAGE_APPLICATION_ID: optional,
    VONAGE_PRIVATE_KEY: optional,
    VONAGE_FROM: optional.default("TellMed"),
  }),
  aikido,
  postgres: z.object({
    DATABASE_URL: required,
    // PEM text (one line is fine) or a file path: the CA a remote database's certificate must chain to.
    DATABASE_CA_CERT: optional,
    // Exactly "true": connect to a remote database without verifying it (logged as a warning).
    DATABASE_TLS_INSECURE: optional,
    // Read by the TLS rule only: postgres.js connects to PGHOST when the URL names no host, and
    // in production a remote database is always verified.
    PGHOST: optional,
    NODE_ENV: optional,
  }),
  espresso: z.object({
    ESPRESSO_API_KEY: required,
    ESPRESSO_BASE_URL: optional.default("https://ls-espresso-openai-yezmxbhcwq-ew.a.run.app/v1"),
  }),
};

export type Partner = keyof typeof schemas;

export class PartnerNotConfigured extends Error {
  readonly partner: Partner;
  readonly missing: string[];

  constructor(partner: Partner, missing: string[]) {
    super(`${partner} is not configured: set ${missing.join(", ")} in .env`);
    this.name = "PartnerNotConfigured";
    this.partner = partner;
    this.missing = missing;
  }
}

/** Empty strings in .env count as unset. */
function source() {
  return Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== ""));
}

function reader<Schema extends z.ZodType>(partner: Partner, schema: Schema) {
  return (): z.infer<Schema> => {
    const parsed = schema.safeParse(source());

    if (parsed.success) return parsed.data;

    throw new PartnerNotConfigured(
      partner,
      parsed.error.issues.map((issue) => issue.path.join(".")),
    );
  };
}

/** `env.gemini()` returns that partner's parsed env or throws PartnerNotConfigured. */
export const env = {
  gemini: reader("gemini", schemas.gemini),
  gradium: reader("gradium", schemas.gradium),
  vonage: reader("vonage", schemas.vonage),
  aikido: reader("aikido", schemas.aikido),
  postgres: reader("postgres", schemas.postgres),
  espresso: reader("espresso", schemas.espresso),
};

export function isConfigured(partner: Partner): boolean {
  return schemas[partner].safeParse(source()).success;
}

export function partnerStatus() {
  const values = source();

  return Object.fromEntries(
    Object.entries(schemas).map(([name, schema]) => [name, schema.safeParse(values).success]),
  );
}

/** Wrap a client factory so it runs once, on first use. */
export function lazy<Client>(make: () => Client): () => Client {
  let client: Client | undefined;

  return () => {
    client ??= make();

    return client;
  };
}
