import { useQuery } from "@tanstack/react-query";
import { settings } from "@tlaf/settings";
import { useSyncExternalStore } from "react";

const { id, connectionPage, version: latestVersion } = settings.extension;
const EXTENSION_URL = `chrome-extension://${id}`;

/** The extension's own page, which asks people whether to connect it to this server. */
export const CONNECT_URL = `${EXTENSION_URL}/${connectionPage}?server=${encodeURIComponent(window.location.origin)}`;

/** Firefox gives the extension another address in every browser, so nothing here can find it or
 * lead to its page. People get there by the extension's button in the toolbar. */
export const isFirefox = navigator.userAgent.includes("Firefox/");

/** The build puts them into the web app, the same files for every server. */
const DOWNLOADS = {
  chromium: "/tlaf-extension.zip",
  firefox: "/tlaf-extension-firefox.zip",
};
export const DOWNLOAD_URL = isFirefox ? DOWNLOADS.firefox : DOWNLOADS.chromium;
export const OTHER_DOWNLOAD_URL = isFirefox ? DOWNLOADS.chromium : DOWNLOADS.firefox;

/** The extension writes its version here on the pages of the server it is connected to. */
const ATTRIBUTE = "data-tlaf-extension";

function subscribe(listener: () => void) {
  // It can also be connected or disconnected while the page is open.
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributeFilter: [ATTRIBUTE] });
  return () => observer.disconnect();
}

export type Extension =
  | { state: "missing" }
  /** Not connected to this server, and Firefox does not tell whether it is there. */
  | { state: "unknown" }
  /** `disconnected`: it records to another server, or to none yet. */
  | { state: "disconnected" | "connected"; version: string; isOutdated: boolean };

/** The extension in this browser, or null until that is known. */
export function useExtension(): Extension | null {
  const connected = useSyncExternalStore(subscribe, () =>
    document.documentElement.getAttribute(ATTRIBUTE),
  );
  const { data: installed } = useQuery({
    queryKey: ["extension"],
    queryFn: readInstalledVersion,
    enabled: connected == null && !isFirefox,
    // People come back from installing it.
    refetchOnWindowFocus: "always",
  });
  if (connected != null) return describe("connected", connected);
  if (isFirefox) return { state: "unknown" };
  if (installed === undefined) return null;
  return installed == null ? { state: "missing" } : describe("disconnected", installed);
}

/** Any page may read the extension's manifest, so this works before it is connected. */
async function readInstalledVersion(): Promise<string | null> {
  try {
    const response = await fetch(`${EXTENSION_URL}/manifest.json`);
    const manifest: { version: string } = await response.json();
    return manifest.version;
  } catch {
    // The only way to learn that it is not there.
    return null;
  }
}

/** The same extension works with every server, so it can also be newer than this one. */
const describe = (state: "disconnected" | "connected", version: string): Extension => ({
  ...{ state, version },
  isOutdated: version.localeCompare(latestVersion, undefined, { numeric: true }) < 0,
});
