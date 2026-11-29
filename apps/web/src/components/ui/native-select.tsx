import * as React from "react"
import { cn } from "cn"
import { ArrowDown01Icon } from "@hugeicons/core-free-icons"
import { Icon } from "@/components/Icon.tsx"

type NativeSelectProps = React.ComponentProps<"select">

/**
 * A native `<select>` shaped like the inputs: a pill of the same height, border, focus ring and
 * tokens. `className` goes on the wrapper (width, placement); the rest goes on the select.
 */
function NativeSelect({ className, ...props }: NativeSelectProps) {
  return (
    <div
      className={cn(
        "group/native-select relative w-fit min-w-0 has-[select:disabled]:opacity-50",
        className
      )}
      data-slot="native-select-wrapper"
    >
      <select
        data-slot="native-select"
        className="h-9 w-full min-w-0 cursor-pointer appearance-none truncate rounded-full border border-input bg-transparent py-1 pr-9 pl-4 text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:bg-input/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:hover:bg-input/50 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40"
        {...props}
      />
      <span
        className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-muted-foreground"
        data-slot="native-select-icon"
      >
        <Icon icon={ArrowDown01Icon} />
      </span>
    </div>
  )
}

function NativeSelectOption({ className, ...props }: React.ComponentProps<"option">) {
  return (
    <option
      data-slot="native-select-option"
      className={cn("bg-popover text-popover-foreground", className)}
      {...props}
    />
  )
}

export { NativeSelect, NativeSelectOption }
