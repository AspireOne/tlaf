import {
  RECORDER_PORT,
  type BackgroundRequest,
  type RecorderMessage,
  type StartReply,
  type StartRequest,
  type UploadState,
} from "#/shared/messages.ts";

import { api, ApiError, appUrl } from "./api-client.ts";
import { createUploadQueue } from "./upload-queue.ts";

/** Meet tabs that are recording. */
const recorders = new Set<chrome.runtime.Port>();

const queue = createUploadQueue(() => recorders.forEach((port) => sendState(port)));
queue.resume();

function sendState(port: chrome.runtime.Port): void {
  port.postMessage({ problem: queue.problem() } satisfies UploadState);
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== RECORDER_PORT) return;
  const tabId = port.sender?.tab?.id;
  let takeId: number | null = null;
  recorders.add(port);
  sendState(port);
  void showBadge(tabId, true);

  port.onMessage.addListener((message: RecorderMessage) => {
    if (message.type === "recording") {
      ({ takeId } = message);
      return;
    }
    if (message.upload.type === "finish") takeId = null;
    void queue.add(message.upload);
  });
  port.onDisconnect.addListener(() => {
    recorders.delete(port);
    void showBadge(tabId, false);
    // The tab was closed or left Meet in the middle of a recording.
    if (takeId != null) void queue.add({ type: "finish", takeId });
  });
});

async function showBadge(tabId: number | undefined, isRecording: boolean): Promise<void> {
  if (tabId == null) return;
  // Fails for a tab that is already closed, which has no badge to clear.
  await chrome.action.setBadgeText({ tabId, text: isRecording ? "REC" : "" }).catch(() => null);
}

chrome.runtime.onMessage.addListener((request: BackgroundRequest, _sender, reply) => {
  if (request.type === "open-app") {
    void chrome.tabs.create({ url: appUrl(request.path) });
    return false;
  }
  void startRecording(request).then(reply);
  // Keeps the channel open for the reply.
  return true;
});

chrome.action.onClicked.addListener(() => void chrome.tabs.create({ url: appUrl("/") }));

async function startRecording({ meetCode, title }: StartRequest): Promise<StartReply> {
  try {
    const { data } = await api.POST("/api/recordings", { body: { meetCode, title } });
    return data == null ? { ok: false, reason: "failed" } : { ok: true, ...data };
  } catch (error) {
    console.error("Could not start recording", error);
    if (!(error instanceof ApiError)) return { ok: false, reason: "offline" };
    if (error.code === "signed_out") return { ok: false, reason: "signed-out" };
    if (error.code === "already_recording") return { ok: false, reason: "already-recording" };
    return { ok: false, reason: "failed" };
  }
}
