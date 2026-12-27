import React from "react";
import ReactDOM from "react-dom/client";
import { Analytics } from "@vercel/analytics/react";
import App from "./App";
import "./style.css";

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((error) => {
      console.error("LedgerLift service worker registration failed:", error);
    });
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
    <Analytics
      beforeSend={(event) => {
        try {
          const consent = localStorage.getItem("ledgerlift_analytics_consent_v1") === "granted";
          const savedAt = Number(localStorage.getItem("ledgerlift_analytics_consent_at") || 0);
          const valid = savedAt > 0 && Date.now() - savedAt < 180 * 24 * 60 * 60 * 1000;
          return consent && valid ? event : null;
        } catch {
          return null;
        }
      }}
    />
  </React.StrictMode>
);
