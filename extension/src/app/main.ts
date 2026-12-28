// Runs next to the web app: tells it that the extension is connected to its server, and the
// extension that somebody else may be signed in.
import { settings } from "@tlaf/settings";

import { sendToBackground } from "#/shared/messages.ts";
import { readServer, watchServer } from "#/shared/storage.ts";

/** Another program on the same host gets this script too: match patterns cannot name a port. */
const isOurs = (server: string | null) => server === window.location.origin;

function show(server: string | null): void {
  const { dataset } = document.documentElement;
  if (isOurs(server)) dataset["tlafExtension"] = settings.extension.version;
  else delete dataset["tlafExtension"];
}

async function checkAccount(hasChanged: boolean): Promise<void> {
  try {
    if (isOurs(await readServer())) await sendToBackground({ type: "check-account", hasChanged });
  } catch (error) {
    // After an update of the extension, a newer copy of this script does it.
    console.warn("Could not tell the extension that the account may have changed", error);
  }
}

void readServer().then(show);
watchServer(show);
void checkAccount(false);
// The web app announces it here when somebody signs in or out.
new BroadcastChannel("account").addEventListener("message", () => void checkAccount(true));
