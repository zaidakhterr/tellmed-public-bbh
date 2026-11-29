import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { Feedback } from "./Feedback.tsx";
import "./index.css";

const root = document.getElementById("root");

if (root)
  createRoot(root).render(
    <StrictMode>
      <App />
      <Feedback />
    </StrictMode>,
  );
