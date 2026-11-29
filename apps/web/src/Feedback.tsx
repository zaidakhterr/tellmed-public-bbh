import { lazy, Suspense } from "react";

/**
 * Agentation's toolbar for leaving notes on the running page: click an element,
 * write what should change, and the note goes to the annotation store that
 * `VITE_AGENTATION_ENDPOINT` names, where the coding agents read it. The
 * variable is set in the environment of the one dev server that is being
 * reviewed. Everywhere else it is unset, and the package is never loaded.
 */
const endpoint = import.meta.env.VITE_AGENTATION_ENDPOINT;

const Toolbar = endpoint
  ? lazy(async () => {
      const { Agentation } = await import("agentation");

      return { default: Agentation };
    })
  : undefined;

export function Feedback() {
  if (!Toolbar) return null;

  return (
    <Suspense fallback={null}>
      <Toolbar endpoint={endpoint} />
    </Suspense>
  );
}
