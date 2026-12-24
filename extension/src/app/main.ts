// Runs next to the web app: tells it that the extension is connected to its server.
import { settings } from "@tlaf/settings";

import { readServer, watchServer } from "#/shared/storage.ts";

function show(server: string | null): void {
  const { dataset } = document.documentElement;
  // Another program on the same host gets this script too: match patterns cannot name a port.
  if (server === window.location.origin) dataset["tlafExtension"] = settings.extension.version;
  else delete dataset["tlafExtension"];
}

void readServer().then(show);
watchServer(show);
