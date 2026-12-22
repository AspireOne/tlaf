// Runs next to Meet's page: shows the button and carries the recording to the background.
import { samplesToBase64 } from "#/shared/base64.ts";
import {
  onWindowMessage,
  postToWindow,
  RECORDER_PORT,
  type BackgroundRequest,
  type PageEvent,
  type RecorderMessage,
  type StartReply,
  type Upload,
  type UploadState,
} from "#/shared/messages.ts";

import { readMeetCode, readMeetingTitle } from "./meeting-info.ts";
import { createWidget } from "./widget.ts";

type Take = { meetingId: string; takeId: number; nextSeq: number };

let take: Take | null = null;
let port: chrome.runtime.Port | null = null;

const widget = createWidget({
  onStart: () => void start(),
  onStop: () => {
    widget.show({ view: "stopping" });
    postToWindow("to-page", { type: "stop" });
  },
  onOpenMeeting: (meetingId) => void request({ type: "open-app", path: `/meetings/${meetingId}` }),
  onSignIn: () => void request({ type: "open-app", path: "/" }),
});

const request = <Reply>(message: BackgroundRequest) =>
  chrome.runtime.sendMessage<BackgroundRequest, Reply>(message);

async function start(): Promise<void> {
  const meetCode = readMeetCode(window.location);
  if (meetCode == null || take != null) return;
  widget.show({ view: "starting" });
  const title = readMeetingTitle(document.title, meetCode);
  const reply = await request<StartReply>({ type: "start-recording", meetCode, title }).catch(
    // The extension was updated under an open Meet tab.
    (): StartReply => ({ ok: false, reason: "failed" }),
  );
  if (!reply.ok) {
    widget.show({ view: "error", reason: reply.reason });
    return;
  }
  take = { meetingId: reply.meetingId, takeId: reply.takeId, nextSeq: 0 };
  connect(take.takeId);
  postToWindow("to-page", { type: "start" });
}

/** The open port tells the background that this tab is recording. */
function connect(takeId: number): void {
  const opened = chrome.runtime.connect({ name: RECORDER_PORT });
  port = opened;
  opened.postMessage({ type: "recording", takeId } satisfies RecorderMessage);
  opened.onMessage.addListener(({ problem }: UploadState) => widget.setProblem(problem));
  opened.onDisconnect.addListener(() => {
    if (take == null || port !== opened) return;
    try {
      // Browsers restart an extension's background now and then.
      connect(takeId);
    } catch (error) {
      // The extension was updated or removed, and this page can no longer reach it.
      console.error("Tl;Af lost its background:", error);
      take = null;
      port = null;
      postToWindow("to-page", { type: "stop" });
      widget.show({ view: "error", reason: "interrupted" });
    }
  });
}

const upload = (message: Upload) =>
  port?.postMessage({ type: "upload", upload: message } satisfies RecorderMessage);

onWindowMessage("from-page", (event: PageEvent) => {
  switch (event.type) {
    case "call":
      if (event.inCall) widget.show({ view: "ready" });
      else if (take == null) widget.hideUnlessDone();
      return;
    case "started":
      widget.show({ view: "recording", startedAt: Date.now() });
      return;
    case "start-failed":
      console.error("Tl;Af could not record:", event.message);
      finish();
      widget.show({ view: "error", reason: "failed" });
      return;
    case "audio": {
      if (take == null) return;
      const { channel, startMs, samples } = event.piece;
      const { takeId } = take;
      const seq = take.nextSeq++;
      upload({ type: "audio", takeId, seq, channel, startMs, samples: samplesToBase64(samples) });
      return;
    }
    case "activity":
      if (take != null) upload({ type: "activity", takeId: take.takeId, activity: event.activity });
      return;
    case "stopped":
      if (take != null) widget.show({ view: "done", meetingId: take.meetingId });
      finish();
  }
});

function finish(): void {
  if (take == null) return;
  upload({ type: "finish", takeId: take.takeId });
  take = null;
  port?.disconnect();
  port = null;
}
