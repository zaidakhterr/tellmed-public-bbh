import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { Segment, Segmented } from "@/components/Segmented.tsx";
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

/**
 * EN / DE as the app's segmented control. `stretch` spans the column in equal halves (the
 * clinic's sidebar); `className` and `data-testid` reach the track.
 */
export function LanguageSwitcher({
  stretch = false,
  className,
  testId,
}: {
  stretch?: boolean;
  className?: string;
  testId?: string;
}) {
  const { language, setLanguage } = useLanguage();

  return (
    <Segmented aria-label="Language" stretch={stretch} className={className} data-testid={testId}>
      {languages.map((each) => (
        <Segment
          key={each}
          lang={each}
          title={languageNames[each]}
          pressed={language === each}
          className="uppercase"
          onClick={() => setLanguage(each)}
        >
          {each}
        </Segment>
      ))}
    </Segmented>
  );
}
