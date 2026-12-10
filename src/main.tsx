import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    const preloader = document.getElementById("app-preloader");
    if (!preloader) return;
    preloader.classList.add("app-preloader-hidden");
    preloader.addEventListener("transitionend", () => preloader.remove(), { once: true });
  });
});
