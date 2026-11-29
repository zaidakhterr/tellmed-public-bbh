import {
  Calendar03Icon,
  Logout03Icon,
  Menu01Icon,
  Settings02Icon,
  TaskDaily01Icon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons";
import { type ReactNode, useRef, useState } from "react";
import { Link, NavLink } from "react-router";
import { Icon } from "@/components/Icon.tsx";
import { Logo, LogoMark } from "@/components/Logo.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet.tsx";
import { LanguageSwitcher, useLanguage, useStrings } from "../i18n/index.ts";
import { languageNames, languages } from "../i18n/language.ts";
import { adminStrings } from "./adminStrings.ts";
import type { Staff } from "./Clinic.tsx";
import { strings } from "./strings.ts";

/**
 * The signed-in portal's frame: a sidebar on wide screens; on a phone a bar on top whose menu
 * button opens the same sidebar as a sheet. Every link stays under /clinic.
 */
export function Shell({
  staff,
  onSignOut,
  children,
}: {
  staff: Staff;
  onSignOut: () => void;
  children: ReactNode;
}) {
  const t = useStrings(strings);
  const [menuOpen, setMenuOpen] = useState(false);
  const content = useRef<HTMLElement>(null);

  return (
    // A page with two columns that fills the window (`data-clinic-fill`, the appointment) makes
    // the frame exactly as tall as the window from lg on; every other page grows and scrolls.
    <div className="min-h-dvh md:grid md:grid-cols-[16rem_minmax(0,1fr)] lg:has-[[data-clinic-fill]]:h-dvh lg:has-[[data-clinic-fill]]:grid-rows-[minmax(0,1fr)]">
      {/* The first stop for a keyboard: past the navigation, straight to the page. */}
      <a
        href="#clinic-content"
        // Moves the focus itself: following the address would add a history entry, and the
        // appointment's Back would then only come back to this same page.
        onClick={(event) => {
          event.preventDefault();
          content.current?.focus();
        }}
        className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:top-3 focus-visible:left-3 focus-visible:z-50 focus-visible:rounded-full focus-visible:bg-primary focus-visible:px-4 focus-visible:py-2 focus-visible:text-sm focus-visible:font-medium focus-visible:text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        data-testid="skip-to-content"
      >
        {t.skipToContent}
      </a>
      {/* Scrolls by itself when the window is too short for it (a long clinic name, large text). */}
      <aside className="sticky top-0 hidden h-dvh overflow-y-auto overscroll-contain border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:block">
        <SidebarContent staff={staff} onSignOut={onSignOut} />
      </aside>

      <header className="sticky top-0 z-30 flex min-h-14 items-center gap-2 border-b bg-background/90 px-4 pt-[env(safe-area-inset-top)] backdrop-blur contrast-more:bg-background contrast-more:backdrop-blur-none md:hidden [@media(prefers-reduced-transparency:reduce)]:bg-background [@media(prefers-reduced-transparency:reduce)]:backdrop-blur-none">
        <Link
          to="/clinic"
          aria-label={t.home}
          title={staff.clinicName}
          className="flex min-h-11 min-w-0 items-center gap-2 rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <LogoMark className="size-6 shrink-0" />
          <span className="truncate font-medium">{staff.clinicName}</span>
        </Link>
        <Button
          variant="outline"
          size="icon"
          className="ml-auto rounded-full max-md:size-11"
          aria-label={t.menu}
          onClick={() => setMenuOpen(true)}
        >
          <Icon icon={Menu01Icon} />
        </Button>
      </header>
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent
          side="left"
          className="w-72 overflow-y-auto overscroll-contain bg-sidebar p-0 text-sidebar-foreground"
        >
          <SheetTitle className="sr-only">{t.menu}</SheetTitle>
          {/* Following a link in the sheet closes it. */}
          <SidebarContent
            staff={staff}
            onSignOut={onSignOut}
            onNavigate={() => setMenuOpen(false)}
          />
        </SheetContent>
      </Sheet>

      <main
        ref={content}
        id="clinic-content"
        tabIndex={-1}
        className="min-w-0 px-4 pt-5 pb-24 outline-none md:px-8 md:pt-8 lg:has-[[data-clinic-fill]]:flex lg:has-[[data-clinic-fill]]:min-h-0 lg:has-[[data-clinic-fill]]:flex-col lg:has-[[data-clinic-fill]]:pb-20"
      >
        {children}
      </main>
    </div>
  );
}

function SidebarContent({
  staff,
  onSignOut,
  onNavigate,
}: {
  staff: Staff;
  onSignOut: () => void;
  onNavigate?: () => void;
}) {
  const t = useStrings(strings);
  const a = useStrings(adminStrings);

  const item = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-11 items-center gap-3 rounded-full px-4 py-2.5 text-sm font-medium touch-manipulation select-none transition-transform duration-(--duration-press) ease-out active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none ${
      isActive
        ? "bg-sidebar-primary text-sidebar-primary-foreground"
        : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
    }`;

  return (
    <div className="flex min-h-full flex-col gap-6 p-4">
      {/* Every block shares the column's two edges; text inside starts 16 px in, like the
          navigation's icons. */}
      <div className="grid gap-4 pt-2">
        <Link
          to="/clinic"
          aria-label={t.home}
          onClick={onNavigate}
          className="flex min-h-11 items-center justify-self-start rounded-full px-4 py-1 text-lg focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none"
        >
          <Logo markClassName="size-6" />
        </Link>
        <div className="rounded-lg bg-sidebar-accent px-4 py-3 text-sidebar-accent-foreground">
          <p className="text-xs opacity-80">{t.title}</p>
          <p className="font-medium leading-snug break-words" data-testid="clinic-name">
            {staff.clinicName}
          </p>
        </div>
      </div>

      <nav aria-label={t.navigation}>
        <ul className="grid gap-1">
          <li>
            <NavLink to="/clinic" end className={item} onClick={onNavigate}>
              <Icon icon={Calendar03Icon} className="size-5" />
              {t.calendar}
            </NavLink>
          </li>
          <li>
            <NavLink to="/clinic/appointments" className={item} onClick={onNavigate}>
              <Icon icon={TaskDaily01Icon} className="size-5" />
              {t.appointments}
            </NavLink>
          </li>
          {staff.role === "admin" && (
            <>
              <li>
                <NavLink to="/clinic/members" className={item} onClick={onNavigate}>
                  <Icon icon={UserGroupIcon} className="size-5" />
                  {a.members}
                </NavLink>
              </li>
              <li>
                <NavLink to="/clinic/settings" className={item} onClick={onNavigate}>
                  <Icon icon={Settings02Icon} className="size-5" />
                  {a.settings}
                </NavLink>
              </li>
            </>
          )}
        </ul>
      </nav>

      <div className="mt-auto grid gap-3">
        <SidebarLanguage />
        <section
          aria-label={t.signedInAs}
          className="grid gap-3 rounded-lg border border-sidebar-border bg-background/60 p-4"
          data-testid="signed-in-account"
          data-role={staff.role}
        >
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{t.signedInAs}</p>
            <p className="line-clamp-2 font-medium wrap-anywhere" title={staff.name}>
              {staff.name}
            </p>
            <p className="text-xs text-muted-foreground">{roleName(t, staff.role)}</p>
          </div>
          <Button variant="outline" className="rounded-full max-md:h-11" onClick={onSignOut}>
            <Icon icon={Logout03Icon} />
            {t.signOut}
          </Button>
        </section>
      </div>
    </div>
  );
}

/** The sidebar's language switch: the column's full width, two equal halves. */
function SidebarLanguage() {
  const { language, setLanguage } = useLanguage();

  return (
    <div
      className="grid grid-cols-2 gap-1 rounded-full bg-sidebar-accent p-1 text-sm"
      role="group"
      aria-label="Language"
      data-testid="sidebar-language"
    >
      {languages.map((each) => (
        <button
          key={each}
          type="button"
          lang={each}
          title={languageNames[each]}
          aria-pressed={language === each}
          className={`min-h-9 rounded-full px-3 font-medium uppercase max-md:min-h-11 touch-manipulation select-none transition-transform duration-(--duration-press) ease-out active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-none ${
            language === each
              ? "bg-sidebar-primary text-sidebar-primary-foreground"
              : "text-sidebar-accent-foreground hover:bg-background/60"
          }`}
          onClick={() => setLanguage(each)}
        >
          {each}
        </button>
      ))}
    </div>
  );
}

export function roleName(t: Record<`role_${Staff["role"]}`, string>, role: Staff["role"]): string {
  return t[`role_${role}`];
}

/** The bar above the sign-in form: the logo (to the portal's home) and the language switcher. */
export function TopBar() {
  const t = useStrings(strings);

  return (
    <header className="mx-auto flex max-w-md items-center justify-between px-4 pt-3">
      <Link
        to="/clinic"
        aria-label={t.home}
        className="-ml-1 flex min-h-11 items-center rounded-full px-1 py-1 text-base focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <Logo markClassName="size-5" />
      </Link>
      <LanguageSwitcher />
    </header>
  );
}
