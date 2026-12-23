import { appUrl } from "./api-client.ts";

import type { FinalStage } from "#/shared/storage.ts";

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

/** The id is the path to open, so a click works even after the background was restarted. */
async function notify(path: string, { title, message }: Notice): Promise<void> {
  const iconUrl = chrome.runtime.getURL("icons/128.png");
  await chrome.notifications.create(path, { type: "basic", iconUrl, title, message });
}

chrome.notifications.onClicked.addListener((path) => {
  void chrome.tabs.create({ url: appUrl(path) });
  void chrome.notifications.clear(path);
});

export const notifyAboutNotes = (meetingId: string, stage: FinalStage, title: string | null) =>
  notify(`/meetings/${meetingId}`, NOTES[stage](title ?? UNNAMED));

const SIGN_IN = "/";

export const notifySignedOut = () =>
  notify(SIGN_IN, {
    title: "Nahrávka čeká na odeslání",
    message: "Přihlaste se do Tl;Af, pak se odešle sama.",
  });

export const withdrawSignedOut = () => chrome.notifications.clear(SIGN_IN);
