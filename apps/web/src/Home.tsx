import { useSearchParams } from "react-router";
import { useStrings } from "./i18n/index.ts";
import { CallScreen } from "./patient/Entry.tsx";
import { Atlas } from "./screens.tsx";
import { strings } from "./strings.ts";

/** Slug of the clinic the seed creates. */
const demoClinic = "demo";

/**
 * The home page is the patient's call screen for the demo clinic. The clinic
 * portal is reached only by its address, /clinic.
 */
export function Home() {
  const [query] = useSearchParams();

  // The old address of the atlas; /dev/atlas is the same page.
  if (query.has("atlas")) return <Atlas />;

  return <CallScreen slug={demoClinic} />;
}

export function NotFound() {
  const t = useStrings(strings);

  return (
    <main className="mx-auto max-w-md px-4 pt-10">
      <p className="text-muted-foreground">{t.notFound}</p>
    </main>
  );
}
