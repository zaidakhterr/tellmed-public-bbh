import { type ReactNode, type RefObject, useEffect, useRef } from "react";

/**
 * A box that scrolls inside: a labelled region, a Tab stop while there is anything to scroll,
 * and a faded edge on the side where there is more (`fade-edges` in index.css). What it knows is
 * written to the element (`data-more-above`, `data-more-below`, `tabindex`), never to state, so
 * scrolling and a poll's answer render nothing.
 *
 * `className` sizes the scrolling element (a cap on a phone, the height left on a wide screen);
 * `frameClassName` the frame around it that carries the focus ring, which the fade would cut.
 */
export function ScrollBox({
  label,
  className = "",
  frameClassName = "",
  testId,
  children,
}: {
  label: string;
  className?: string;
  frameClassName?: string;
  testId?: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLElement>(null);

  useScrollEdges(box, true);

  return (
    <div
      className={`rounded-lg has-[>:focus-visible]:ring-2 has-[>:focus-visible]:ring-ring ${frameClassName}`}
    >
      <section
        ref={box}
        aria-label={label}
        data-testid={testId}
        className={`fade-edges overflow-y-auto rounded-lg outline-none ${className}`}
      >
        <div>{children}</div>
      </section>
    </div>
  );
}

/**
 * Marks a scrolling element's edges for `fade-edges` (`data-more-above`, `data-more-below`) as it
 * scrolls, resizes or a child grows; `focusable` also makes it a Tab stop while it has
 * anything to scroll. Written to the element, so nothing renders.
 */
export function useScrollEdges(ref: RefObject<HTMLElement | null>, focusable: boolean) {
  useEffect(() => {
    const element = ref.current;

    if (!element) return;

    const update = () => {
      const below = element.scrollHeight - element.clientHeight - element.scrollTop;

      element.toggleAttribute("data-more-above", element.scrollTop > 1);
      element.toggleAttribute("data-more-below", below > 1);

      if (focusable) element.tabIndex = element.scrollHeight > element.clientHeight + 1 ? 0 : -1;
    };

    update();
    element.addEventListener("scroll", update, { passive: true });

    // The box changes size with the window; its content with a poll's answer.
    const observer = new ResizeObserver(update);

    observer.observe(element);

    for (const child of element.children) observer.observe(child);

    return () => {
      element.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [ref, focusable]);
}
