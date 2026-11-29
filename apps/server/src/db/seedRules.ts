/**
 * What a re-run of `pnpm db:seed` does to a value an earlier seed wrote. Pure, so the rule is
 * tested without a database: a value that is still exactly what the earlier seed wrote moves to
 * the new default; anything else (a name an admin set) stays.
 */

/** `current` if someone changed it, else the new default. */
export function reseeded(current: string, earlier: string, next: string): string {
  return current === earlier ? next : current;
}

export type ClinicText = { name: string; language: string };

/** The demo clinic as a fresh seed writes it. */
export const clinicSeed: ClinicText = { name: "Lindenpark Clinic", language: "en" };

/** The demo clinic as seeds before 29 Nov 2026 wrote it (German name and reports). */
export const earlierClinicSeed: ClinicText = { name: "Praxis am Lindenpark", language: "de" };

/**
 * The clinic's name and language after a re-run; each moves on its own. The name moves whenever
 * it is still the earlier seeded one. `de` is also a choice an admin can make, so the language
 * moves only on the run that upgrades a database still holding the earlier, German seed
 * (`upgrading`: its seeded intakes were German); later runs leave it as an admin set it.
 */
export function clinicOnReseed(current: ClinicText, upgrading: boolean): ClinicText {
  return {
    name: reseeded(current.name, earlierClinicSeed.name, clinicSeed.name),
    language: upgrading
      ? reseeded(current.language, earlierClinicSeed.language, clinicSeed.language)
      : current.language,
  };
}

/** The reception account's name, now and as earlier seeds wrote it. */
export const receptionName = "Lindenpark Reception";
export const earlierReceptionName = "Empfang Lindenpark";
