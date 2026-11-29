import { Call02Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/Icon.tsx";
import { Button } from "@/components/ui/button.tsx";
import { type Language, useLanguage } from "../../i18n/index.ts";
import { emergencyStrings } from "./strings.ts";

/**
 * The fixed "call 112" page. It shows the patient's language first and the
 * other one below, so nobody misses it whatever the switcher says.
 */
export function Emergency() {
  const { language } = useLanguage();
  const other: Language = language === "de" ? "en" : "de";
  const t = emergencyStrings[language];
  const second = emergencyStrings[other];

  return (
    // One column that can shrink: with large text a long word breaks instead of pushing the
    // page wider than the screen.
    <main
      className="mx-auto grid max-w-md grid-cols-[minmax(0,1fr)] gap-6 px-4 pt-8 pb-[max(2.5rem,env(safe-area-inset-bottom))] [overflow-wrap:anywhere]"
      data-testid="emergency"
    >
      <section
        className="grid grid-cols-[minmax(0,1fr)] gap-4 rounded-xl bg-emergency p-5 text-emergency-foreground"
        lang={language}
      >
        <h1 className="text-3xl font-bold leading-tight text-balance">{t.title}</h1>
        <p className="text-lg leading-snug">{t.body}</p>
        <Button
          size="lg"
          // With large text the icon sits above the words rather than squeezing them.
          className="min-h-16 flex-wrap bg-emergency-foreground px-4 text-xl font-bold text-emergency-ink hover:bg-emergency-foreground/90"
          nativeButton={false}
          render={<a href="tel:112" />}
        >
          <Icon icon={Call02Icon} className="size-6" />
          {t.call}
        </Button>
        <p className="text-sm">{t.saved}</p>
      </section>
      <section className="grid gap-2 px-1 text-muted-foreground" lang={other}>
        <h2 className="text-lg font-semibold">{second.title}</h2>
        <p className="text-sm leading-snug">{second.body}</p>
      </section>
    </main>
  );
}
