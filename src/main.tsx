import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { DialogProvider } from "./components/shared/Dialogs";
import { ErrorBoundary } from "./components/shared/ErrorBoundary";
import { isMac } from "./lib/platform";
import "./styles/index.css";

document.documentElement.dataset.platform = isMac ? "mac" : "other";

// The webview's own menu offers "Reload", which would drop unsaved drafts. Keep
// it only where it helps: text fields and selected text.
window.addEventListener("contextmenu", (event) => {
  const editable = event.target instanceof Element && event.target.closest("input, textarea");
  if (!editable && !window.getSelection()?.toString()) event.preventDefault();
});

// A file dropped on the window would otherwise replace the app with that file.
for (const type of ["dragover", "drop"] as const) {
  window.addEventListener(type, (event) => {
    if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
  });
}

async function start() {
  // `npm run dev` in a plain browser runs against sample data, which is the
  // quickest way to work on the interface.
  if (import.meta.env.DEV && !("__TAURI_INTERNALS__" in window)) {
    await import("./dev/mockBackend");
  }
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <ErrorBoundary>
        <DialogProvider>
          <App />
        </DialogProvider>
      </ErrorBoundary>
    </React.StrictMode>,
  );
}

void start();
