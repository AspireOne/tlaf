import {
  RECORDER_PORT,
  type BackgroundMessage,
  type RecorderMessage,
  type Upload,
} from "#/shared/messages.ts";

type Take = { takeId: number; meetCode: string };

type LinkEvents = {
  onMessage: (message: Exclude<BackgroundMessage, { type: "accepted" }>) => void;
  /** The extension was updated or removed, and this page can no longer reach it. */
  onLost: () => void;
};

export type BackgroundLink = ReturnType<typeof openBackgroundLink>;

/**
 * Carries one take's uploads to the background. Browsers restart an extension's background now
 * and then, so everything is kept here until the background says that it has it.
 */
export function openBackgroundLink(take: Take, { onMessage, onLost }: LinkEvents) {
  const unaccepted: Upload[] = [];
  let hasEnded = false;
  /** Null once it is no longer needed. */
  let port: chrome.runtime.Port | null = connect();

  function connect(): chrome.runtime.Port {
    const opened = chrome.runtime.connect({ name: RECORDER_PORT });
    opened.onMessage.addListener((message: BackgroundMessage) => {
      if (message.type === "accepted") unaccepted.shift();
      else onMessage(message);
    });
    opened.onDisconnect.addListener(() => {
      if (port !== opened) return;
      try {
        port = connect();
      } catch (error) {
        console.error("Tl;Af lost its background:", error);
        port = null;
        onLost();
      }
    });
    post(opened, { type: "follow", ...take, isRecording: !hasEnded || unaccepted.length > 0 });
    for (const upload of unaccepted) post(opened, { type: "upload", upload });
    return opened;
  }

  return {
    upload(upload: Upload): void {
      if (upload.type === "finish") hasEnded = true;
      unaccepted.push(upload);
      if (port != null) post(port, { type: "upload", upload });
    },
    close(): void {
      const opened = port;
      port = null;
      opened?.disconnect();
    },
  };
}

function post(port: chrome.runtime.Port, message: RecorderMessage): void {
  try {
    port.postMessage(message);
  } catch (error) {
    // The background just went away. The uploads are sent again once it is back.
    console.warn("Tl;Af could not reach its background:", error);
  }
}
