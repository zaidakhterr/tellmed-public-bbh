/** Queries behind the texted sign-in link: what a token is for. */
import { withSql } from "@tellmed/partners/postgres";

export type LinkFor = {
  clinicSlug: string;
  clinicName: string;
  phone: string;
  expiresAt: Date;
};

/** The clinic and phone a link is for, good or expired (`sessionRules.ts` decides). */
export async function linkFor(tokenHash: string): Promise<LinkFor | undefined> {
  const rows = await withSql(
    (sql) => sql<LinkFor[]>`
      select c.slug as "clinicSlug", c.name as "clinicName", p.phone, l.expires_at as "expiresAt"
      from patient_links l
      join patients p on p.id = l.patient_id
      join clinics c on c.id = p.clinic_id
      where l.token_hash = ${tokenHash}
    `,
  );

  return rows[0];
}
