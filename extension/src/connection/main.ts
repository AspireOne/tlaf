// The extension's own page: shows which server it is connected to, and changes that. Only this
// page can: the browser asks people for permission only after a click on a page of the extension.
import { sendToBackground, type ConnectionState, type ConnectReply } from "#/shared/messages.ts";
import { accessTo, parseServer } from "#/shared/server-address.ts";
import { readServer, watchServer } from "#/shared/storage.ts";

import { drawBacklogs, drawScreen, type Handlers, type Screen } from "./screens.ts";

/** How the web app names its server when it leads people here. */
const SERVER_PARAMETER = "server";
/** The server can go down or come back, and recordings for others arrive, while people look. */
const REFRESH_MS = 3000;
/** The copy button says for this long that it worked. */
const COPIED_MS = 2000;

const main = document.querySelector("main") ?? document.body;
const screenArea = document.createElement("section");
const backlogArea = document.createElement("section");
main.append(screenArea, backlogArea);

let screen: Screen = { view: "address", text: "", isInvalid: false, canCancel: false };
let refreshTimer: ReturnType<typeof setTimeout> | undefined;

const handlers: Handlers = {
  onAddress(text, canCancel) {
    const server = parseServer(text);
    if (server == null) show({ view: "address", text, isInvalid: true, canCancel });
    else void readServer().then((current) => showServer(server, current));
  },
  onConnect: (server, replaces) => void connect(server, replaces),
  onChange: (text, canCancel) => show({ view: "address", text, isInvalid: false, canCancel }),
  onCancel() {
    forgetNamedServer();
    void showConnected();
  },
  onCopy: (server) => void copy(server),
  onAllow: (server) => void allow(server).then(refresh),
  onRetry: () => void showConnected(),
  onDisconnect: () => void sendToBackground({ type: "disconnect" }),
  onDiscard: (server) => void sendToBackground({ type: "discard", server }).then(refresh),
};

function show(next: Screen): void {
  screen = next;
  drawScreen(screenArea, screen, handlers);
}

/** Asks whether to connect to a server, unless the extension is connected to it already. */
function showServer(server: string, current: string | null): void {
  if (server === current) void showConnected();
  else show({ view: "confirm", server, replaces: current, failure: null, isBusy: false });
}

async function showConnected(): Promise<void> {
  const server = await readServer();
  if (server == null) {
    show({ view: "address", text: "", isInvalid: false, canCancel: false });
  } else show({ view: "connected", server, status: null, isCopied: false });
  await refresh();
}

async function connect(server: string, replaces: string | null): Promise<void> {
  const confirm = { view: "confirm", server, replaces } as const;
  show({ ...confirm, failure: null, isBusy: true });
  const reply = (await allow(server))
    ? await sendToBackground<ConnectReply>({ type: "connect", server })
    : ({ ok: false, reason: "no-access" } as const);
  if (!reply.ok) {
    show({ ...confirm, failure: reply.reason, isBusy: false });
    return;
  }
  forgetNamedServer();
  await showConnected();
}

/** A reload must not ask again. */
const forgetNamedServer = () => history.replaceState(null, "", location.pathname);

async function copy(server: string): Promise<void> {
  await navigator.clipboard.writeText(server);
  const showCopied = (isCopied: boolean) => {
    if (screen.view === "connected") show({ ...screen, isCopied });
  };
  showCopied(true);
  setTimeout(() => showCopied(false), COPIED_MS);
}

/** Lets the browser ask people. Must come right after their click. */
const allow = (server: string) =>
  chrome.permissions.request(accessTo(server)).catch((error: unknown) => {
    console.error("The browser did not ask for access", error);
    return false;
  });

/** Learns how the server and the recordings for others are doing. */
async function refresh(): Promise<void> {
  const state = await sendToBackground<ConnectionState | null>({ type: "read-connection" });
  if (state != null) {
    const { connected, backlogs } = state;
    if (screen.view === "connected" && connected != null) {
      show({ ...screen, ...connected });
    }
    drawBacklogs(backlogArea, backlogs, handlers);
  }
  // Only one, however many refreshes met.
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => void refreshIfSeen(), REFRESH_MS);
}

const refreshIfSeen = async () => (document.hidden ? undefined : refresh());

// People start the server or sign in elsewhere, and come back.
document.addEventListener("visibilitychange", () => void refreshIfSeen());
chrome.permissions.onAdded.addListener(() => void refresh());
chrome.permissions.onRemoved.addListener(() => void refresh());
// Another tab with this page may be the one that changed it.
watchServer((server) => {
  if (screen.view === "connected" || server != null) void showConnected();
});

async function start(): Promise<void> {
  const named = new URLSearchParams(location.search).get(SERVER_PARAMETER);
  const server = parseServer(named ?? "");
  if (server != null) showServer(server, await readServer());
  if (screen.view !== "confirm") await showConnected();
  else await refresh();
}

void start();
