import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import {
  type Language,
  languageNames,
  languages,
  pickLanguage,
  type Strings,
  storageKey,
  stringsFor,
} from "./language.ts";

type LanguageContext = { language: Language; setLanguage: (next: Language) => void };

const Context = createContext<LanguageContext>({ language: "en", setLanguage: () => {} });

/** Storage can throw (private mode, blocked site data); the app works without it. */
function stored(): string | null {
  try {
    return localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

function remember(language: Language) {
  try {
    localStorage.setItem(storageKey, language);
  } catch {
    // Not remembered; the choice still holds until the page is closed.
  }
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setChosen] = useState<Language>(() =>
    pickLanguage(stored(), navigator.languages ?? [navigator.language]),
  );

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  function setLanguage(next: Language) {
    remember(next);
    setChosen(next);
  }

  return <Context.Provider value={{ language, setLanguage }}>{children}</Context.Provider>;
}

export function useLanguage(): LanguageContext {
  return useContext(Context);
}

/** An area's strings in the current language: `const t = useStrings(strings)`. */
export function useStrings<Keys extends string>(strings: Strings<Keys>): Record<Keys, string> {
  return stringsFor(strings, useLanguage().language);
}

export function LanguageSwitcher() {
  const { language, setLanguage } = useLanguage();

  return (
    <div className="flex rounded-full bg-muted p-1 text-xs" role="group" aria-label="Language">
      {languages.map((each) => (
        <button
          key={each}
          type="button"
          lang={each}
          title={languageNames[each]}
          aria-pressed={language === each}
          className={`relative rounded-full px-3 py-1.5 font-medium uppercase transition-colors after:absolute after:-inset-y-2 after:inset-x-0 ${
            language === each ? "bg-primary text-primary-foreground" : "text-muted-foreground"
          }`}
          onClick={() => setLanguage(each)}
        >
          {each}
        </button>
      ))}
    </div>
  );
}
