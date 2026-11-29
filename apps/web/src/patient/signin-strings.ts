import { defineStrings } from "../i18n/index.ts";

/** Strings of the sign-in page a texted link opens (/c/:slug/sign-in). */
export const strings = defineStrings({
  en: {
    loading: "Loading…",
    question: "Sign in to {clinic} as the phone ending in ··{end}?",
    note: "Only continue if this is your number.",
    continue: "Continue",
    signingIn: "Signing in…",
    failed: "Something went wrong. Please try again.",
  },
  de: {
    loading: "Wird geladen…",
    question: "Bei {clinic} mit der Nummer anmelden, die auf ··{end} endet?",
    note: "Fahren Sie nur fort, wenn das Ihre Nummer ist.",
    continue: "Weiter",
    signingIn: "Anmeldung läuft…",
    failed: "Etwas ist schiefgelaufen. Bitte versuchen Sie es noch einmal.",
  },
});
