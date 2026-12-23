import { useSyncExternalStore } from "react";

/** `public/theme.js` reads it too. */
const STORAGE_KEY = "theme";

export type Theme = "light" | "dark" | "system";

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab changed it.
  window.addEventListener("storage", apply);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", apply);
  };
}

function read(): Theme {
  const stored = localStorage.getItem(STORAGE_KEY);
  return stored === "light" || stored === "dark" ? stored : "system";
}

function apply(): void {
  const theme = read();
  if (theme === "system") delete document.documentElement.dataset["theme"];
  else document.documentElement.dataset["theme"] = theme;
  listeners.forEach((listener) => listener());
}

function setTheme(theme: Theme): void {
  if (theme === "system") localStorage.removeItem(STORAGE_KEY);
  else localStorage.setItem(STORAGE_KEY, theme);
  apply();
}

/** The chosen color scheme, remembered in this browser. */
export function useTheme() {
  return { theme: useSyncExternalStore(subscribe, read), setTheme };
}
