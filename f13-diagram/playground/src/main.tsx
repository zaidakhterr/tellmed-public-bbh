import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import type { Manifest } from "./format.ts";
import "./styles.css";

const manifest: Manifest = await (
  await fetch(`${import.meta.env.BASE_URL}atlas/manifest.json`)
).json();

// ?f13=0 leaves the F13 figures out, to see the fallbacks (v1 layers, the placeholder knee).
if (new URLSearchParams(location.search).get("f13") === "0")
  for (const [id, file] of Object.entries(manifest.files))
    if (file.source === "f13") delete manifest.files[id];

// SAFETY: index.html has the #root element.
createRoot(document.getElementById("root") as HTMLElement).render(<App manifest={manifest} />);
