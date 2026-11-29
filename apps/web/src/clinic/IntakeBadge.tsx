import { Badge } from "@/components/ui/badge.tsx";
import { useStrings } from "../i18n/index.ts";
import { strings } from "./strings.ts";

// A badge keeps to one line until the card is too narrow for it (large text), then wraps.
const wraps = "h-auto max-w-full shrink text-left whitespace-normal";

/** Flags an emergency or an unfinished intake; a completed one needs no badge. */
export function IntakeBadge({ status }: { status: "open" | "completed" | "emergency" | null }) {
  const t = useStrings(strings);

  if (status === "emergency")
    return (
      <Badge variant="destructive" className={wraps}>
        {t.emergency}
      </Badge>
    );

  if (status === "open")
    return (
      <Badge variant="secondary" className={wraps}>
        {t.intakeOpen}
      </Badge>
    );

  if (status === null)
    return (
      <Badge variant="outline" className={wraps}>
        {t.noIntake}
      </Badge>
    );

  return null;
}
