import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./ui/styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./ui/App";
import { appEvents } from "./ui/analytics-adapter";
import { initAnalytics } from "./analytics/track";
import { registerServiceWorker } from "./sw-register";

initAnalytics();
registerServiceWorker();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App events={appEvents} />
  </StrictMode>,
);
