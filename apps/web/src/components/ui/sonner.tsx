import { useSyncExternalStore } from "react"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CheckmarkCircle02Icon, InformationCircleIcon, Alert02Icon, CancelCircleIcon, Loading03Icon } from "@hugeicons/core-free-icons"
import { Icon } from "@/components/Icon.tsx"

function watchHtmlClass(changed: () => void) {
  const observer = new MutationObserver(changed)

  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })

  return () => observer.disconnect()
}

/**
 * Toasts follow the app's theme, the `dark` class on <html>, never the operating system: the
 * app is light by default, and Sonner's `system` would put dark toasts on the light page. They
 * take the page's font and a size that grows with the reader's text size, and on a phone they
 * stay below the notch.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  const theme = useSyncExternalStore(watchHtmlClass, () =>
    document.documentElement.classList.contains("dark") ? "dark" : "light"
  )

  return (
    <Sonner
      theme={theme}
      className="toaster group"
      mobileOffset={{ top: "max(16px, env(safe-area-inset-top, 0px))" }}
      icons={{
        success: (
          <Icon icon={CheckmarkCircle02Icon} className="size-4" />
        ),
        info: (
          <Icon icon={InformationCircleIcon} className="size-4" />
        ),
        warning: (
          <Icon icon={Alert02Icon} className="size-4" />
        ),
        error: (
          <Icon icon={CancelCircleIcon} className="size-4" />
        ),
        loading: (
          <Icon icon={Loading03Icon} className="size-4 animate-spin" />
        ),
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
          fontFamily: "inherit",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast",
        },
        style: { fontSize: "0.875rem", lineHeight: "1.25rem" },
      }}
      {...props}
    />
  )
}

export { Toaster }
