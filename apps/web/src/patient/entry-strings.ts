import { defineStrings } from "../i18n/index.ts";

/** Strings of the patient's call screen (/ and /c/:slug). */
export const strings = defineStrings({
  en: {
    loading: "Loading…",
    unknownClinic: "This clinic does not exist.",
    welcome: "Tell us what is wrong, by voice. No forms.",
    phoneLabel: "Your mobile number",
    phoneHint: "International format, for example +49 151 2345678.",
    phoneInvalid: "Please enter the number with its country code, starting with +.",
    send: "Text me a link",
    sending: "Sending…",
    wouldText: "We would text you this link. For the demo, open it here:",
    texted: "We texted you a link. You can also open it here:",
    openLink: "Open my link",
    onPhone: "We sent a link to your phone. Open it there to continue.",
    notTexted: "We could not send the text. Please try again in a few minutes.",
    hello: "Hello",
    appointments: "Your appointments",
    with: "with",
    failed: "Something went wrong. Please try again.",
    call: "Call TellMed",
    connecting: "Connecting…",
  },
  de: {
    loading: "Wird geladen…",
    unknownClinic: "Diese Praxis gibt es nicht.",
    welcome: "Erzählen Sie uns mit Ihrer Stimme, was Ihnen fehlt. Ohne Formulare.",
    phoneLabel: "Ihre Handynummer",
    phoneHint: "Internationales Format, zum Beispiel +49 151 2345678.",
    phoneInvalid: "Bitte geben Sie die Nummer mit Ländervorwahl ein, beginnend mit +.",
    send: "Link per SMS senden",
    sending: "Wird gesendet…",
    wouldText: "Diesen Link würden wir Ihnen per SMS schicken. Für die Demo öffnen Sie ihn hier:",
    texted: "Wir haben Ihnen einen Link geschickt. Sie können ihn auch hier öffnen:",
    openLink: "Meinen Link öffnen",
    onPhone:
      "Wir haben Ihnen einen Link aufs Handy geschickt. Öffnen Sie ihn dort, um weiterzumachen.",
    notTexted:
      "Wir konnten die SMS nicht senden. Bitte versuchen Sie es in ein paar Minuten noch einmal.",
    hello: "Hallo",
    appointments: "Ihre Termine",
    with: "bei",
    failed: "Etwas ist schiefgelaufen. Bitte versuchen Sie es noch einmal.",
    call: "TellMed anrufen",
    connecting: "Verbinde…",
  },
});
