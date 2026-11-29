import type { ComponentProps } from "react";
import { cn } from "@/lib/utils.ts";

/**
 * The one segmented control: pick one of two or three. A pill track in the muted tint; the
 * chosen segment is a pill in the page's background colour with a faint shadow, its label in
 * the foreground colour, the others muted. 36 px tall (a clinic screen adds `max-md:h-11` for
 * its 44 px phone targets); each segment reaches 44 px for a finger with an invisible margin.
 * The tabs in `components/ui/tabs.tsx` take the same two class lists, so a tab list looks the
 * same; a choice between views or languages is `Segmented` with `Segment` buttons
 * (`aria-pressed`) instead.
 */
export const segmentedTrack =
  "inline-flex h-9 w-fit max-w-full items-center gap-0.5 rounded-full bg-muted p-[3px] text-sm";

/** One segment: `aria-pressed="true"` (a button) or `data-active` (a tab) marks the chosen one. */
export const segmentedItem =
  "relative inline-flex h-full min-w-0 items-center justify-center gap-1.5 rounded-full px-2.5 font-medium whitespace-nowrap sm:px-3 text-muted-foreground touch-manipulation select-none outline-none transition-[scale] duration-(--duration-press) ease-out after:absolute after:inset-x-0 after:-inset-y-2 hover:text-foreground active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm data-active:bg-background data-active:text-foreground data-active:shadow-sm motion-reduce:transition-none motion-reduce:active:scale-100 [&_svg]:pointer-events-none [&_svg]:shrink-0";

/**
 * The track, a `role="group"`: give it an `aria-label`. `stretch` spans the width it is given
 * with equal segments; otherwise each segment hugs its label.
 */
export function Segmented({
  stretch = false,
  className,
  ...props
}: ComponentProps<"div"> & { stretch?: boolean }) {
  return (
    <div
      role="group"
      data-slot="segmented"
      className={cn(segmentedTrack, stretch && "flex w-full *:flex-1", className)}
      {...props}
    />
  );
}

/** One segment of a `Segmented` track; `pressed` is whether it is the chosen one. */
export function Segment({
  pressed,
  className,
  ...props
}: ComponentProps<"button"> & { pressed: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={cn(segmentedItem, className)}
      {...props}
    />
  );
}
