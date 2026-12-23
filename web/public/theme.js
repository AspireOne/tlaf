// Runs before the first paint, so that a chosen theme does not flash the other one.
// Without a choice there is no attribute, and the page follows the system (see app.css).
const theme = globalThis.localStorage.getItem("theme");
if (theme === "light" || theme === "dark")
  globalThis.document.documentElement.dataset.theme = theme;
