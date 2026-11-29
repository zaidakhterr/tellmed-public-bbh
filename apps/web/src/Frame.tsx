import { Link, Outlet, useLocation } from "react-router";
import { Logo } from "@/components/Logo.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Toaster } from "@/components/ui/sonner.tsx";
import { LanguageSwitcher, useStrings } from "./i18n/index.ts";
import { strings } from "./strings.ts";

/**
 * Every screen sits in this frame, so the language switcher is always there. The frame is a
 * column as tall as the screen at least; a screen that fills it and scrolls inside (the
 * conversation, marked `data-fill`) makes it exactly as tall, so that screen gets the room the
 * header leaves, however tall the header is (a notch, large text, a wrapped switcher).
 */
export function Frame() {
  const t = useStrings(strings);
  // The clinic portal brings its own sidebar and top bar (clinic/Shell.tsx).
  const clinic = useLocation().pathname.startsWith("/clinic");

  return (
    <div className="flex min-h-dvh flex-col has-[[data-fill]]:h-dvh">
      <header
        className={`mx-auto ${clinic ? "hidden" : "flex"} w-full max-w-md flex-none flex-wrap items-center justify-between gap-2 px-4 pt-[max(0.75rem,env(safe-area-inset-top))]`}
      >
        <Button
          variant="ghost"
          size="sm"
          // The 32 px link gets a 44 px tap target.
          className="relative -ml-2.5 text-base after:absolute after:-inset-y-1.5 after:inset-x-0"
          nativeButton={false}
          render={<Link to="/" aria-label={t.home} />}
        >
          <Logo markClassName="size-5" />
        </Button>
        <LanguageSwitcher />
      </header>
      <div className="min-h-0 flex-1">
        <Outlet />
      </div>
      <Toaster position="top-center" />
    </div>
  );
}
