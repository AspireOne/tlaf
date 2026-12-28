import { settings } from "@tlaf/settings";

import { accessTo, hasAccess } from "#/shared/server-address.ts";
import { forgetServer, readServer, saveAccount, saveServer } from "#/shared/storage.ts";

import { ApiError, createApi, NoAccessError } from "./api-client.ts";

import type { ConnectReply, ServerStatus } from "#/shared/messages.ts";

/** Whether an address leads to a Tl;Af server, and who is signed in there, which is remembered. */
export async function checkServer(server: string): Promise<ServerStatus> {
  try {
    const api = createApi(server, settings.extension.checkServerSeconds);
    const { data }: { data?: unknown } = await api.GET("/api/health");
    // Another program may answer any question with some JSON.
    const isTlaf = typeof data === "object" && data != null && "app" in data && data.app === "tlaf";
    if (!isTlaf) return "not-tlaf";
    const { data: user } = await api.GET("/api/me");
    if (user != null) await saveAccount({ server, userId: user.id });
    return "ready";
  } catch (error) {
    if (error instanceof NoAccessError) return "no-access";
    if (error instanceof ApiError && error.code === "signed_out") return "signed-out";
    // A proxy says so when the server behind it is down.
    if (!(error instanceof ApiError) || error.status >= 500) return "offline";
    return "not-tlaf";
  }
}

/** New recordings go to this server from now on, if it proves to be one. */
export async function connect(server: string): Promise<ConnectReply> {
  try {
    return await tryToConnect(server);
  } catch (error) {
    console.error("Could not connect to", server, error);
    return { ok: false, reason: "failed" };
  }
}

async function tryToConnect(server: string): Promise<ConnectReply> {
  const status = await checkServer(server);
  if (status !== "ready" && status !== "signed-out") {
    console.warn("Did not connect to", server, status);
    return { ok: false, reason: status };
  }
  await registerAppScript(server);
  await saveServer(server);
  await runAppScript(server);
  console.info("Connected to", server);
  return { ok: true };
}

export async function disconnect(): Promise<void> {
  await forgetServer();
  await chrome.scripting.unregisterContentScripts();
}

/** The server whose web app the tab shows, or null. A click on the toolbar button lets us look. */
export async function findServerIn(tabId: number): Promise<string | null> {
  const readOrigin = () =>
    document.querySelector('meta[name="application-name"][content="Tl;Af"]') == null
      ? null
      : location.origin;
  try {
    const [frame] = await chrome.scripting.executeScript({ target: { tabId }, func: readOrigin });
    return frame?.result ?? null;
  } catch {
    // One of the browser's own pages.
    return null;
  }
}

const APP_SCRIPT = "app.js";

/** Lets the server's web app know that the extension is connected to it, on every page it opens.
 * Browsers forget it with every update of the extension. */
export async function registerAppScript(server: string): Promise<void> {
  await chrome.scripting.unregisterContentScripts();
  await chrome.scripting.registerContentScripts([
    { id: "app", matches: accessTo(server).origins, js: [APP_SCRIPT], runAt: "document_start" },
  ]);
}

/** For the pages that are already open. */
export const runAppScript = (server: string) =>
  runInOpenTabs(accessTo(server).origins, [APP_SCRIPT]);

export async function runInOpenTabs(matches: string[], files: string[]): Promise<void> {
  for (const { id } of await chrome.tabs.query({ url: matches })) {
    if (id == null) continue;
    await chrome.scripting
      .executeScript({ target: { tabId: id }, files })
      .catch((error: unknown) => console.warn("Could not reach an open tab", error));
  }
}

/** Gives the browser's permission back, unless a server that is still needed depends on it. */
export async function releaseAccess(server: string, inUse: string[]): Promise<void> {
  const connected = await readServer();
  const needed = connected == null ? inUse : [...inUse, connected];
  const { origins } = accessTo(server);
  if (needed.some((other) => accessTo(other).origins[0] === origins[0])) return;
  if (await hasAccess(server)) await chrome.permissions.remove({ origins });
}
