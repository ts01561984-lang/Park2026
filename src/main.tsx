import React from "react";
import ReactDOM from "react-dom/client";
import Index from "./routes/index";
import "./styles.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode><Index /></React.StrictMode>
);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      // PWA is optional; the app remains usable without service-worker support.
    });
  });
}