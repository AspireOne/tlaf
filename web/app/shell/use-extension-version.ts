import { useSyncExternalStore } from "react";

/** The extension writes its version here on the pages of this app. */
const ATTRIBUTE = "data-tlaf-extension";

function subscribe(listener: () => void) {
  // It can also be installed while the page is open.
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributeFilter: [ATTRIBUTE] });
  return () => observer.disconnect();
}

/** The version of the extension in this browser, or null without one. */
export const useExtensionVersion = () =>
  useSyncExternalStore(subscribe, () => document.documentElement.getAttribute(ATTRIBUTE));
