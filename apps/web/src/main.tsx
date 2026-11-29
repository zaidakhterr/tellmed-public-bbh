import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { Feedback } from "./Feedback.tsx";
import "./index.css";
// Sonner's rules as a file, after the app's own, where its run-time <style> used to land
// (vite.config.ts takes that <style> out of the build).
import "sonner/dist/styles.css";

const root = document.getElementById("root");

if (root)
  createRoot(root).render(
    <StrictMode>
      <App />
      <Feedback />
    </StrictMode>,
  );
