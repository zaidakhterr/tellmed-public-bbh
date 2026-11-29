/**
 * The demo account switcher: sign in as any account of the fictional clinic `demo` with no
 * password. A demo aid only. Both routes answer 404 unless `DEMO_ACCOUNTS=true`, and both queries
 * name the clinic slug `demo` in their SQL, so no other clinic's account is ever listed or signed
 * in. It must stay off for a real clinic: anyone who can open the page could act as its staff.
 */
import { withSql } from "@tellmed/partners/postgres";
import { createMiddleware } from "hono/factory";
import { type StaffRole, type StaffSession, staffColumns } from "../db/sessions.ts";

const demoClinicSlug = "demo";

/** Read on every request, so the flag can't be left on by a cached value. */
export function demoAccountsOn(): boolean {
  return process.env.DEMO_ACCOUNTS === "true";
}

/** 404 unless the switcher is on; put it first, before any validator. */
export const demoAccountsOnly = createMiddleware(async (c, next) => {
  if (!demoAccountsOn()) return c.json({ error: "not found" }, 404);
  await next();
});

export type DemoAccount = { id: string; name: string; role: StaffRole };

/** The demo clinic's accounts: admin first, then reception, then the doctors by name. */
export async function demoAccounts(): Promise<DemoAccount[]> {
  return withSql(
    (sql) => sql<DemoAccount[]>`
      select s.id, s.name, s.role
      from staff s join clinics c on c.id = s.clinic_id
      where c.slug = ${demoClinicSlug}
      order by case s.role when 'admin' then 0 when 'reception' then 1 else 2 end, s.name
    `,
  );
}

/** One account of the demo clinic, or nothing for any other id. */
export async function demoAccount(id: string): Promise<StaffSession | undefined> {
  const rows = await withSql(
    (sql) => sql<StaffSession[]>`
      select ${sql.unsafe(staffColumns)}
      from staff s join clinics c on c.id = s.clinic_id
      where s.id = ${id} and c.slug = ${demoClinicSlug}
    `,
  );

  return rows[0];
}
