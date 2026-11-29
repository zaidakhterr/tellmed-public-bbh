import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { cn } from "@/lib/utils.ts";

/**
 * Every icon in the app: one Hugeicons free (stroke rounded) icon at one stroke width, coloured
 * by `currentColor`. It is 16 px by its attributes, so a button's own icon size still applies;
 * a `size-*` class sets another size. An icon is decoration unless it gets a `label`: the button
 * or link around it carries the accessible name.
 */
export function Icon({
  icon,
  className,
  label,
}: {
  icon: IconSvgElement;
  className?: string;
  label?: string;
}) {
  return (
    <HugeiconsIcon
      icon={icon}
      size={16}
      strokeWidth={1.8}
      focusable={false}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? "img" : undefined}
      className={cn("shrink-0", className)}
    />
  );
}
