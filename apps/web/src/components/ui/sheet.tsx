import * as React from "react"
import { Dialog as SheetPrimitive } from "@base-ui/react/dialog"
import { cn } from "cn"

import { Button } from "@/components/ui/button"
import { Cancel01Icon } from "@hugeicons/core-free-icons"
import { Icon } from "@/components/Icon.tsx"
import { closesOnRelease, type DragSample, dragOffset, releaseSpeed } from "@/components/sheetDrag.ts"

function Sheet({ ...props }: SheetPrimitive.Root.Props) {
  return <SheetPrimitive.Root data-slot="sheet" {...props} />
}

function SheetTrigger({ ...props }: SheetPrimitive.Trigger.Props) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose({ ...props }: SheetPrimitive.Close.Props) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />
}

function SheetPortal({ ...props }: SheetPrimitive.Portal.Props) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />
}

function SheetOverlay({ className, ...props }: SheetPrimitive.Backdrop.Props) {
  return (
    <SheetPrimitive.Backdrop
      data-slot="sheet-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-black/10 transition-opacity duration-(--duration-sheet) ease-out data-ending-style:opacity-0 data-ending-style:duration-(--duration-sheet-out) data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-xs",
        className
      )}
      {...props}
    />
  )
}

/**
 * The grab handle of a bottom sheet. While the finger is down the sheet is the finger: its
 * position is written straight to the element (no state, no transition). Letting go hands over
 * to the sheet's own transition, from where the finger left it: back up, or out through the
 * bottom when it was dragged or flicked far enough (`sheetDrag.ts`). Decorative for assistive
 * technology: the close button and Escape close the sheet there.
 */
function SheetHandle({ onClose }: { onClose: () => void }) {
  const drag = React.useRef<{
    pointer: number
    from: number
    samples: DragSample[]
    popup: HTMLElement
  } | null>(null)

  function start(event: React.PointerEvent<HTMLDivElement>) {
    // One finger drags; a second one changes nothing.
    if (drag.current || (event.pointerType === "mouse" && event.button !== 0)) return

    const popup = event.currentTarget.closest<HTMLElement>('[data-slot="sheet-content"]')

    if (!popup) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = {
      pointer: event.pointerId,
      from: event.clientY,
      samples: [{ at: event.timeStamp, y: event.clientY }],
      popup,
    }
    popup.style.transition = "none"
  }

  function move(event: React.PointerEvent<HTMLDivElement>) {
    const current = drag.current

    if (!current || current.pointer !== event.pointerId) return
    current.popup.style.translate = `0 ${dragOffset(event.clientY - current.from)}px`
    current.samples.push({ at: event.timeStamp, y: event.clientY })

    if (current.samples.length > 8) current.samples.shift()
  }

  function end(event: React.PointerEvent<HTMLDivElement>, cancelled: boolean) {
    const current = drag.current

    if (!current || current.pointer !== event.pointerId) return
    drag.current = null

    const { popup } = current
    const closes =
      !cancelled &&
      closesOnRelease({
        moved: event.clientY - current.from,
        speed: releaseSpeed(current.samples),
        height: popup.offsetHeight,
      })

    popup.style.transition = ""

    if (!closes) {
      popup.style.translate = ""

      return
    }

    // The sheet stays where the finger left it until its closing style is on, so it leaves
    // from there instead of first starting back up.
    const leaving = new MutationObserver(() => {
      if (!popup.hasAttribute("data-ending-style")) return
      leaving.disconnect()
      popup.style.translate = ""
    })

    leaving.observe(popup, { attributes: true, attributeFilter: ["data-ending-style"] })
    onClose()
  }

  return (
    <div
      data-slot="sheet-handle"
      aria-hidden="true"
      className="absolute top-0 left-1/2 z-10 flex h-11 w-32 -translate-x-1/2 cursor-grab touch-none justify-center pt-2 active:cursor-grabbing"
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={(event) => end(event, false)}
      onPointerCancel={(event) => end(event, true)}
    >
      <span className="h-1 w-10 rounded-full bg-muted-foreground/30" />
    </div>
  )
}

function SheetContent({
  className,
  children,
  side = "right",
  showCloseButton = true,
  onDragClose,
  ...props
}: SheetPrimitive.Popup.Props & {
  side?: "top" | "right" | "bottom" | "left"
  showCloseButton?: boolean
  /** A bottom sheet gets a grab handle; dragging or flicking it down calls this to close. */
  onDragClose?: () => void
}) {
  return (
    <SheetPortal>
      <SheetOverlay />
      <SheetPrimitive.Popup
        data-slot="sheet-content"
        data-side={side}
        className={cn(
          "fixed z-50 flex flex-col gap-4 bg-popover bg-clip-padding text-sm text-popover-foreground shadow-lg transition-[translate,opacity] duration-(--duration-sheet) ease-drawer motion-reduce:transition-opacity data-ending-style:opacity-0 data-ending-style:duration-(--duration-sheet-out) data-starting-style:opacity-0 data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-auto data-[side=bottom]:rounded-t-2xl data-[side=bottom]:pb-[env(safe-area-inset-bottom,0px)] data-[side=bottom]:data-ending-style:translate-y-full data-[side=bottom]:data-starting-style:translate-y-full data-[side=left]:inset-y-0 data-[side=left]:left-0 data-[side=left]:h-full data-[side=left]:w-3/4 data-[side=left]:border-r data-[side=left]:data-ending-style:translate-x-[-2.5rem] data-[side=left]:data-starting-style:translate-x-[-2.5rem] data-[side=right]:inset-y-0 data-[side=right]:right-0 data-[side=right]:h-full data-[side=right]:w-3/4 data-[side=right]:border-l data-[side=right]:data-ending-style:translate-x-[2.5rem] data-[side=right]:data-starting-style:translate-x-[2.5rem] data-[side=top]:inset-x-0 data-[side=top]:top-0 data-[side=top]:h-auto data-[side=top]:rounded-b-2xl data-[side=top]:data-ending-style:translate-y-[-2.5rem] data-[side=top]:data-starting-style:translate-y-[-2.5rem] data-[side=left]:sm:max-w-sm data-[side=right]:sm:max-w-sm",
          className
        )}
        {...props}
      >
        {side === "bottom" && onDragClose && <SheetHandle onClose={onDragClose} />}
        {children}
        {showCloseButton && (
          <SheetPrimitive.Close
            data-slot="sheet-close"
            render={
              <Button
                variant="ghost"
                className="absolute top-3 right-3 after:absolute after:-inset-1.5"
                size="icon"
              />
            }
          >
            <Icon icon={Cancel01Icon} />
            <span className="sr-only">Close</span>
          </SheetPrimitive.Close>
        )}
      </SheetPrimitive.Popup>
    </SheetPortal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-0.5 p-4", className)}
      {...props}
    />
  )
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 p-4", className)}
      {...props}
    />
  )
}

function SheetTitle({ className, ...props }: SheetPrimitive.Title.Props) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn(
        "font-heading text-base font-medium text-foreground",
        className
      )}
      {...props}
    />
  )
}

function SheetDescription({
  className,
  ...props
}: SheetPrimitive.Description.Props) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
}
