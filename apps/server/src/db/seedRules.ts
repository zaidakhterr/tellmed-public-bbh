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

/** The password every seeded demo account gets when the seed is not told another. */
export const demoPassword = "tellmed-demo";

export type SeedPassword = { ok: true; password: string } | { ok: false; error: string };

/**
 * The seeded staff accounts' password: `SEED_STAFF_PASSWORD` when set. The known demo password
 * is for development and the fictional demo clinic only, so a seed run in production
 * (`NODE_ENV=production`) without the variable is refused: it would give an admin account a
 * password anyone can read in this repository.
 */
export function seedPassword(set: string | undefined, nodeEnv: string | undefined): SeedPassword {
  if (set) return { ok: true, password: set };

  if (nodeEnv === "production") {
    return { ok: false, error: "set SEED_STAFF_PASSWORD: production gets no known demo password" };
  }

  return { ok: true, password: demoPassword };
}

/**
 * Whether the seed prints sign-in links. They are live tokens, so only when asked for and never
 * in production, where output goes to logs others read.
 */
export function printsLinks(asked: boolean, nodeEnv: string | undefined): boolean {
  return asked && nodeEnv !== "production";
}
