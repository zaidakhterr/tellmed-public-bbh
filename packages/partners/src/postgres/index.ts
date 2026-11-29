import { readFileSync } from "node:fs";
import postgres from "postgres";
import { env, isConfigured, lazy } from "../env.ts";
import { caText, type TlsPlan, tlsPlan } from "./tls.ts";

/**
 * ClickHouse Managed Postgres, or any Postgres: the app's data (clinics,
 * patients, intakes, appointments). Uses postgres.js:
 * https://github.com/porsager/postgres
 */
/**
 * The schema the app's tables live in: `DB_SCHEMA`, default `public`. Parallel
 * work uses one schema each in the same database.
 */
export function schemaName(): string {
  const name = process.env.DB_SCHEMA?.trim() || "public";

  if (!/^[a-z_][a-z0-9_]*$/.test(name))
    throw new Error(`DB_SCHEMA must be a plain lower-case name`);

  return name;
}

/**
 * The TLS plan for the configured database (`tls.ts`): TLS for every remote
 * host, verified once DATABASE_CA_CERT names its CA.
 */
export function databaseTls(): TlsPlan {
  const vars = env.postgres();

  const ca = caText({ caCert: vars.DATABASE_CA_CERT, url: vars.DATABASE_URL }, (path) =>
    readFileSync(path, "utf8"),
  );

  if (!ca.ok) return ca;

  return tlsPlan({ url: vars.DATABASE_URL, ca: ca.ca, insecure: vars.DATABASE_TLS_INSECURE });
}

/**
 * Check the database's TLS settings at start: a refused setting throws with its
 * reason, an insecure one logs its warning. Without DATABASE_URL it does nothing.
 */
export function checkDatabaseTls(log: (line: string) => void = console.log): void {
  if (!isConfigured("postgres")) return;

  const plan = databaseTls();

  if (!plan.ok) throw new Error(`database TLS refused: ${plan.error}`);

  if (plan.warning) console.warn(`warning: ${plan.warning}`);

  log(`database TLS: ${plan.describe}`);
}

function connect() {
  const plan = databaseTls();

  if (!plan.ok) throw new Error(`database TLS refused: ${plan.error}`);

  return postgres(plan.url, {
    ssl: plan.ssl,
    max: 10,
    idle_timeout: 20,
    connect_timeout: 10,
    // Every connection looks in DB_SCHEMA first, so the SQL never names a schema.
    connection: { search_path: schemaName() },
    onnotice: () => {},
  });
}

const pool = lazy(connect);

export type Sql = ReturnType<typeof connect>;

/** The client inside `sql.begin(...)`. */
export type { TransactionSql } from "postgres";

/**
 * Run queries with a tagged-template client, on one shared pool:
 *
 *   const users = await withSql((sql) => sql<User[]>`SELECT * FROM users WHERE id = ${id}`);
 */
export async function withSql<Result>(run: (sql: Sql) => Promise<Result>): Promise<Result> {
  return run(pool());
}

export async function serverVersion(): Promise<string> {
  const rows = await withSql((sql) => sql<{ version: string }[]>`SELECT version() AS version`);

  return rows[0]?.version ?? "unknown";
}

/** Close the pool, so a one-off script can exit. */
export async function closeSql(): Promise<void> {
  await pool().end();
}
