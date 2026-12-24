import { settings } from "@tlaf/settings";
import { vi } from "vitest";

const MANIFEST_URL = `chrome-extension://${settings.extension.id}/manifest.json`;

/**
 * Puts the extension into the browser, connected to no server. Without this, the page finds none.
 * MSW only knows http, and the API client has kept the `fetch` that is replaced here.
 */
export function installExtension(version: string = settings.extension.version): void {
  vi.spyOn(globalThis, "fetch").mockImplementation((url) =>
    url === MANIFEST_URL
      ? Promise.resolve(Response.json({ version }))
      : Promise.reject(new Error("Only the extension's manifest is asked for here")),
  );
}
