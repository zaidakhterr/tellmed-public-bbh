import { UserSwitchIcon } from "@hugeicons/core-free-icons";
import type { InferResponseType } from "hono/client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/Icon.tsx";
import { Button } from "@/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.tsx";
import { api } from "../api.ts";
import { useStrings } from "../i18n/index.ts";
import type { Staff } from "./Clinic.tsx";
import { roleName } from "./Shell.tsx";
import { strings } from "./strings.ts";
import { useWide } from "./useWide.ts";

type Account = InferResponseType<
  (typeof api.clinic)["demo-accounts"]["$get"],
  200
>["accounts"][number];

/**
 * A demo aid, not a feature: a floating "Demo" button that signs in as any account of the demo
 * clinic with no password. It renders nothing unless the server has DEMO_ACCOUNTS=true (the list
 * answers 404 otherwise).
 */
export function DemoSwitcher({
  current,
  onSignedIn,
}: {
  current?: string;
  onSignedIn: (staff: Staff) => void;
}) {
  const t = useStrings(strings);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const wide = useWide();

  useEffect(() => {
    let live = true;

    api.clinic["demo-accounts"].$get().then(
      async (response) => {
        if (live && response.status === 200) setAccounts((await response.json()).accounts);
      },
      () => undefined,
    );

    return () => {
      live = false;
    };
  }, []);

  if (accounts.length === 0) return null;

  async function signInAs(id: string) {
    try {
      const response = await api.clinic["demo-login"].$post({ json: { id } });

      if (response.status === 200) {
        onSignedIn(await response.json());

        return;
      }
    } catch {
      // Falls through to the message below.
    }

    toast.error(t.demoFailed, { id: "account-switched" });
  }

  return (
    // Bottom left on a phone, clear of the body picture's zoom buttons; bottom right on a wide
    // screen, clear of the sidebar's account card.
    <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))] z-40 md:right-[max(1rem,env(safe-area-inset-right))] md:left-auto">
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="secondary"
              className="rounded-full border border-dashed max-md:h-11 max-md:px-4 border-primary/60 shadow-md touch-manipulation select-none transition-transform duration-(--duration-press) ease-out active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100"
              aria-label={t.demoTitle}
              data-testid="demo-switcher"
            />
          }
        >
          <Icon icon={UserSwitchIcon} />
          {t.demo}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="top"
          align={wide ? "end" : "start"}
          className="w-72 rounded-lg p-2"
        >
          <DropdownMenuGroup>
            <DropdownMenuLabel className="grid gap-0.5">
              <span className="font-medium text-foreground">{t.demoTitle}</span>
              <span className="text-xs font-normal">{t.demoHint}</span>
            </DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          {accounts.map((account) => (
            <DropdownMenuItem
              key={account.id}
              className="flex items-center justify-between gap-3 rounded-sm px-3 py-2"
              data-account={account.id}
              data-role={account.role}
              aria-current={account.id === current ? "true" : undefined}
              onClick={() => void signInAs(account.id)}
            >
              {/* In full, on two lines if need be: accounts often differ only at the end. */}
              <span
                className={`min-w-0 wrap-anywhere ${account.id === current ? "font-medium" : ""}`}
              >
                {account.name}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {roleName(t, account.role)}
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
