import postgres from "postgres";
import { env, lazy } from "../env.ts";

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

function connect() {
  const url = new URL(env.postgres().DATABASE_URL);
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";

  return postgres(url.href, {
    // Managed Postgres only accepts TLS, so default to it when the URL has no sslmode.
    ssl: url.searchParams.has("sslmode") || local ? undefined : "require",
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
