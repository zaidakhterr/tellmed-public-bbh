import { defineStrings, useStrings } from "../i18n/index.ts";
import { atlasLayers } from "./manifest.ts";

const strings = defineStrings({
  en: {
    pictures: "Body pictures drawn from",
    licensed: "licensed under",
  },
  de: {
    pictures: "Körperbilder gezeichnet nach",
    licensed: "lizenziert unter",
  },
});

/** True when the diagram version shown is drawn from BodyParts3D (v2 on), which asks for credit. */
const fromBodyParts3D = atlasLayers.some((layer) => layer.description.includes("BodyParts3D"));

/**
 * The attribution CC BY 4.0 asks for, under every body picture. The dataset's
 * name and the licence's stay in English; only the joining words are translated.
 */
export function AtlasCredit() {
  const t = useStrings(strings);

  if (!fromBodyParts3D) return null;

  return (
    <p className="text-[0.7rem] leading-snug text-muted-foreground" data-atlas-credit>
      {t.pictures} BodyParts3D, © The Database Center for Life Science, {t.licensed}{" "}
      <a
        className="underline underline-offset-2"
        href="https://creativecommons.org/licenses/by/4.0/"
        target="_blank"
        rel="noreferrer"
      >
        CC Attribution 4.0 International
      </a>
      .
    </p>
  );
}
