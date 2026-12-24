import type { FinalStage } from "#/shared/storage.ts";
import type { FinishedNotes } from "./notes-watch.ts";

type Notice = { title: string; message: string };

const UNNAMED = "Hovor v Google Meet";

const NOTES: Record<FinalStage, (meeting: string) => Notice> = {
  ready: (meeting) => ({ title: "Zápis je hotový", message: meeting }),
  empty: (meeting) => ({
    title: "V nahrávce nikdo nemluví",
    message: `${meeting}: není z čeho připravit zápis.`,
  }),
  failed: (meeting) => ({
    title: "Zápis se nepodařilo připravit",
    message: `${meeting}: otevřete schůzku a spusťte zpracování znovu.`,
  }),
};

/** The id is the address to open, so a click works even after the background was restarted, and
 * leads to the right server whatever the extension is connected to by then. */
async function notify(url: string, { title, message }: Notice): Promise<void> {
  const iconUrl = chrome.runtime.getURL("icons/128.png");
  await chrome.notifications.create(url, { type: "basic", iconUrl, title, message });
}

chrome.notifications.onClicked.addListener((url) => {
  void chrome.tabs.create({ url });
  void chrome.notifications.clear(url);
});

export const notifyAboutNotes = ({ server, meetingId, stage, title }: FinishedNotes) =>
  notify(`${server}/meetings/${meetingId}`, NOTES[stage](title ?? UNNAMED));

/** Set in storage once people know, because the background is restarted for every attempt. */
const TOLD_SIGNED_OUT = "told-signed-out";

const signInUrl = (server: string) => `${server}/`;

async function readToldServers(): Promise<string[]> {
  const stored = await chrome.storage.session.get<{ [TOLD_SIGNED_OUT]?: string[] }>(
    TOLD_SIGNED_OUT,
  );
  return stored[TOLD_SIGNED_OUT] ?? [];
}

/** Tells once per server that recordings wait until people sign in there. */
export async function notifySignedOut(servers: string[]): Promise<void> {
  const told = await readToldServers();
  await chrome.storage.session.set({ [TOLD_SIGNED_OUT]: servers });
  for (const server of told.filter((s) => !servers.includes(s))) {
    await chrome.notifications.clear(signInUrl(server));
  }
  for (const server of servers.filter((s) => !told.includes(s))) {
    await notify(signInUrl(server), {
      title: "Nahrávka čeká na odeslání",
      message: `Přihlaste se do Tl;Af na ${new URL(server).host}, pak se odešle sama.`,
    });
  }
}
