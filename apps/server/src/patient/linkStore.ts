/** Queries behind the texted sign-in link: admitting a new one, and what a token is for. */
import { withSql } from "@tellmed/partners/postgres";
import { admitLink, keepExpiredMs, type LinkAdmission, type LinkAsk } from "./linkRules.ts";
import { smsLimits } from "./smsCap.ts";

export type LinkRequest = Omit<LinkAsk, "live" | "toNumber" | "total"> & {
  patientId: string;
  clinicId: string;
  phone: string;
  tokenHash: string;
  expiresAt: Date;
};

/**
 * Counts and, when `admitLink` allows it, adds the link, in one transaction under one advisory
 * lock, so two server processes (or a restart) can't both pass the cap. Rows that expired over a
 * day ago go first, so the table stays bounded. Answers whether the link was made and whether it
 * may be texted; the text itself goes out after the commit.
 */
export async function admitPatientLink(request: LinkRequest): Promise<LinkAdmission> {
  return withSql((sql) =>
    sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtext('tellmed.patient_links'))`;
      await tx`delete from patient_links where expires_at < now() - (${keepExpiredMs} * interval '1 millisecond')`;

      const [counts] = await tx<{ live: number; toNumber: number; total: number }[]>`
        select
          (select count(*)::int from patient_links
            where patient_id = ${request.patientId} and expires_at > now()) as live,
          (select count(*)::int from patient_links l join patients p on p.id = l.patient_id
            where p.phone = ${request.phone}
              and l.created_at > now() - (${smsLimits.perNumberMs} * interval '1 millisecond')) as "toNumber",
          (select count(*)::int from patient_links l join patients p on p.id = l.patient_id
            where p.clinic_id = ${request.clinicId}
              and l.created_at > now() - (${smsLimits.totalMs} * interval '1 millisecond')) as total
      `;

      const admitted = admitLink({
        live: counts?.live ?? 0,
        toNumber: counts?.toNumber ?? 0,
        total: counts?.total ?? 0,
        smsConfigured: request.smsConfigured,
        hasOrigin: request.hasOrigin,
        onScreenSwitch: request.onScreenSwitch,
        production: request.production,
      });

      if (admitted.create) {
        await tx`insert into patient_links (token_hash, patient_id, expires_at)
                 values (${request.tokenHash}, ${request.patientId}, ${request.expiresAt})`;
      }

      return admitted;
    }),
  );
}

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
