/** English and German strings, with no i18n library. See language.ts for the rules. */
export { LanguageProvider, LanguageSwitcher, useLanguage, useStrings } from "./I18n.tsx";

export {
  defineStrings,
  isLanguage,
  type Language,
  languages,
  pickLanguage,
  type Strings,
} from "./language.ts";
