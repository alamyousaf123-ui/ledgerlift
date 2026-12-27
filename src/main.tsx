import React from "react";
import ReactDOM from "react-dom/client";
import { Capacitor } from "@capacitor/core";
import { Analytics } from "@vercel/analytics/react";
import App from "./App";
import "./style.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
    {!Capacitor.isNativePlatform() && <Analytics />}
  </React.StrictMode>
);
