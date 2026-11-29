/**
 * `pnpm db:migrate`: apply the SQL files in ./migrations in name order, once
 * each, into the schema named by DB_SCHEMA (default public).
 */
import { readdir, readFile } from "node:fs/promises";
import { closeSql, schemaName, withSql } from "@tellmed/partners/postgres";

const folder = new URL("./migrations/", import.meta.url);

export async function migrate(): Promise<string[]> {
  const schema = schemaName();
  const files = (await readdir(folder)).filter((file) => file.endsWith(".sql")).sort();

  return withSql(async (sql) => {
    await sql`create schema if not exists ${sql(schema)}`;
    await sql`
      create table if not exists migrations (
        name text primary key,
        applied_at timestamptz not null default now()
      )
    `;

    const done = new Set(
      (await sql<{ name: string }[]>`select name from migrations`).map((row) => row.name),
    );

    const applied: string[] = [];

    for (const file of files) {
      if (done.has(file)) continue;

      const text = await readFile(new URL(file, folder), "utf8");

      await sql.begin(async (tx) => {
        await tx.unsafe(text);
        await tx`insert into migrations (name) values (${file})`;
      });
      applied.push(file);
    }

    return applied;
  });
}

if (import.meta.main) {
  const applied = await migrate();

  console.log(
    applied.length > 0
      ? `schema ${schemaName()}: applied ${applied.join(", ")}`
      : `schema ${schemaName()}: up to date`,
  );
  await closeSql();
}
