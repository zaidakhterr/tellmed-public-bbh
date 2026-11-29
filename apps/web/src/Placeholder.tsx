import type { ReactNode } from "react";

/** A screen that is not built yet: says what it is, so a wrong route is easy to spot. */
export function Placeholder({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="mx-auto max-w-md px-4 pt-10">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <div className="mt-2 text-sm text-muted-foreground">{children}</div>
    </main>
  );
}
