/** The pure part of the strings: no React, no browser, so Node's test runner can load it. */
export const languages = ["en", "de"] as const;

export type Language = (typeof languages)[number];

export const languageNames: Record<Language, string> = { en: "English", de: "Deutsch" };

/** localStorage key for the language the patient or staff member picked. */
export const storageKey = "tellmed.language";

export function isLanguage(value: string | null | undefined): value is Language {
  return value === "en" || value === "de";
}

/**
 * A choice made in this browser wins; otherwise the browser's own language
 * ("de-AT" counts as German); otherwise English.
 */
export function pickLanguage(stored: string | null, browser: readonly string[]): Language {
  if (isLanguage(stored)) return stored;

  for (const tag of browser) {
    const base = tag.toLowerCase().split("-")[0];

    if (isLanguage(base)) return base;
  }

  return "en";
}

/**
 * One area's strings in both languages. The keys come from `en`; `de` must
 * have exactly the same ones, so a key missing in either fails typecheck.
 */
export type Strings<Keys extends string> = {
  en: Record<Keys, string>;
  de: NoInfer<Record<Keys, string>>;
};

/** Declare an area's strings (in its `strings.ts`); checks both languages have every key. */
export function defineStrings<Keys extends string>(strings: Strings<Keys>): Strings<Keys> {
  return strings;
}

export function stringsFor<Keys extends string>(
  strings: Strings<Keys>,
  language: Language,
): Record<Keys, string> {
  return strings[language];
}
