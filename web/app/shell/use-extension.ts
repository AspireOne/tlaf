import { useQuery } from "@tanstack/react-query";
import { settings } from "@tlaf/settings";
import { useSyncExternalStore } from "react";

const { id, connectionPage, minimumVersion, site } = settings.extension;
const EXTENSION_URL = `chrome-extension://${id}`;

/** The extension's own page, which asks people whether to connect it to this server. */
export const CONNECT_URL = `${EXTENSION_URL}/${connectionPage}?server=${encodeURIComponent(window.location.origin)}`;

/** Firefox gives the extension another address in every browser, so nothing here can find it or
 * lead to its page. People get there by the extension's button in the toolbar. */
export const isFirefox = navigator.userAgent.includes("Firefox/");

/** The same extension for every server. Firefox offers to install the file it finds there. */
export const INSTALL_URL = isFirefox
  ? `${site}/tlaf.xpi`
  : `https://chromewebstore.google.com/detail/${id}`;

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
  /** `disconnected`: it records to another server, or to none yet. `isManual`: people loaded it from
   * a folder, so the browser never updates it. Firefox does not tell, so there it is always false. */
  | {
      state: "disconnected" | "connected";
      version: string;
      isOutdated: boolean;
      isManual: boolean;
    };

/** The extension in this browser, or null until that is known. */
export function useExtension(): Extension | null {
  const connected = useSyncExternalStore(subscribe, () =>
    document.documentElement.getAttribute(ATTRIBUTE),
  );
  const { data: installed } = useQuery({
    queryKey: ["extension"],
    queryFn: readInstalled,
    enabled: !isFirefox,
    // People come back from installing it.
    refetchOnWindowFocus: "always",
  });
  if (connected != null) {
    return describe("connected", { version: connected, isManual: installed?.isManual ?? false });
  }
  if (isFirefox) return { state: "unknown" };
  if (installed === undefined) return null;
  return installed == null ? { state: "missing" } : describe("disconnected", installed);
}

type Installed = { version: string; isManual: boolean };

/** Any page may read the extension's manifest, so this works before it is connected. */
async function readInstalled(): Promise<Installed | null> {
  try {
    const response = await fetch(`${EXTENSION_URL}/manifest.json`);
    const manifest: { version: string; update_url?: string } = await response.json();
    // The store adds the address of its updates. Our own build has none.
    return { version: manifest.version, isManual: manifest.update_url == null };
  } catch {
    // The only way to learn that it is not there.
    return null;
  }
}

/** Browsers update the extension by themselves, so only one that is too old is worth a word. */
const describe = (state: "disconnected" | "connected", installed: Installed): Extension => ({
  ...{ state, ...installed },
  isOutdated: installed.version.localeCompare(minimumVersion, undefined, { numeric: true }) < 0,
});
