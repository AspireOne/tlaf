import {
  RECORDER_PORT,
  type BackgroundMessage,
  type BackgroundRequest,
  type RecorderMessage,
  type StartReply,
  type StartRequest,
  type Upload,
} from "#/shared/messages.ts";

import { api, ApiError, appUrl } from "./api-client.ts";
import { createNotesWatch } from "./notes-watch.ts";
import { notifyAboutNotes, notifySignedOut, withdrawSignedOut } from "./notifications.ts";
import { showOnToolbar } from "./toolbar.ts";
import { createUploadQueue } from "./upload-queue.ts";

/** Set in storage once people know, because this script is restarted for every attempt. */
const TOLD_SIGNED_OUT = "told-signed-out";

/** A Meet tab that records, or whose recording is still being sent. */
type Recorder = { takeId: number; meetCode: string; isRecording: boolean };

/** Calls whose recording is just starting, and in which tab. */
const starting = new Map<string, { tabId: number | undefined }>();
const FOLLOW_MS = 2000;

const recorders = new Map<chrome.runtime.Port, Recorder>();

const queue = createUploadQueue({
  onChange: () => void showState(),
  onDelivered: (takeId) => tell(takeId, { type: "delivered" }),
  onDeleted(takeId) {
    tell(takeId, { type: "deleted" });
    void notes.forget(takeId);
  },
});
const notes = createNotesWatch({
  isDelivered: async (takeId) => (await queue.count(takeId)) === 0,
  onFinished: (...finished) => void notifyAboutNotes(...finished),
});

queue.resume();
void notes.resume();
void showState();

/** Tells the tab, if it is still there. */
function tell(takeId: number, message: BackgroundMessage): void {
  for (const [port, recorder] of recorders) {
    if (recorder.takeId === takeId) port.postMessage(message);
  }
}

async function showState(): Promise<void> {
  for (const { takeId } of recorders.values()) {
    const waiting = await queue.count(takeId);
    tell(takeId, { type: "uploads", waiting, problem: queue.problem(takeId) });
  }
  const waiting = await queue.count();
  // Read after the wait, or an older state could be shown last.
  const isRecording = [...recorders.values()].some((recorder) => recorder.isRecording);
  const problem = queue.problem();
  await showOnToolbar({ isRecording, waiting, problem });
  // With the tab closed, nothing else would tell that the recording waits for them.
  if (problem === "signed-out" && recorders.size === 0) await notifySignedOutOnce();
  if (problem == null) await forgetSignedOut();
}

async function notifySignedOutOnce(): Promise<void> {
  if (TOLD_SIGNED_OUT in (await chrome.storage.session.get(TOLD_SIGNED_OUT))) return;
  await chrome.storage.session.set({ [TOLD_SIGNED_OUT]: true });
  await notifySignedOut();
}

async function forgetSignedOut(): Promise<void> {
  await chrome.storage.session.remove(TOLD_SIGNED_OUT);
  await withdrawSignedOut();
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== RECORDER_PORT) return;

  port.onMessage.addListener((message: RecorderMessage) => {
    if (message.type === "follow") void follow(port, message);
    else void accept(port, message.upload);
  });
  port.onDisconnect.addListener(() => {
    const recorder = recorders.get(port);
    recorders.delete(port);
    // The tab was closed or left Meet in the middle of a recording.
    if (recorder?.isRecording === true) void endTake(recorder.takeId);
    else void showState();
  });
});

async function follow(port: chrome.runtime.Port, { takeId, ...rest }: Recorder): Promise<void> {
  recorders.set(port, { takeId, ...rest });
  // The last upload may have left while this background was being restarted.
  if (!rest.isRecording && (await queue.count(takeId)) === 0) tell(takeId, { type: "delivered" });
  await showState();
}

async function accept(port: chrome.runtime.Port, upload: Upload): Promise<void> {
  const recorder = recorders.get(port);
  if (upload.type === "finish") {
    if (recorder != null) recorder.isRecording = false;
    await endTake(upload.takeId, upload);
  } else {
    await queue.add(upload);
  }
  // Until then the tab keeps its copy, because this script can be stopped at any moment.
  await queue.whenSafe(upload);
  if (recorders.has(port)) port.postMessage({ type: "accepted" } satisfies BackgroundMessage);
}

async function endTake(takeId: number, finish: Upload = { type: "finish", takeId }): Promise<void> {
  await queue.add(finish);
  await notes.end(takeId).catch(reportNoNotes);
}

/** The recording matters more than the message that its notes are ready. */
const reportNoNotes = (error: unknown) =>
  console.error("Nobody will be told when the notes are ready", error);

chrome.runtime.onMessage.addListener((request: BackgroundRequest, { tab }, reply) => {
  if (request.type === "open-app") {
    void chrome.tabs.create({ url: appUrl(request.path) });
    return false;
  }
  void startRecording(request, tab?.id).then(reply);
  // Keeps the channel open for the reply.
  return true;
});

chrome.action.onClicked.addListener(() => void chrome.tabs.create({ url: appUrl("/") }));

async function startRecording(
  { meetCode, title }: StartRequest,
  tabId: number | undefined,
): Promise<StartReply> {
  // The server would take a second tab of ours for the same recorder after a reload.
  const isRecordedElsewhere = [...recorders].some(
    ([port, recorder]) =>
      recorder.isRecording && recorder.meetCode === meetCode && port.sender?.tab?.id !== tabId,
  );
  const other = starting.get(meetCode);
  if (isRecordedElsewhere || (other != null && other.tabId !== tabId)) {
    return { ok: false, reason: "already-recording-here" };
  }
  const attempt = { tabId };
  starting.set(meetCode, attempt);
  const release = () => {
    // Not a later attempt of the same tab.
    if (starting.get(meetCode) === attempt) starting.delete(meetCode);
  };
  try {
    const { data } = await api.POST("/api/recordings", { body: { meetCode, title } });
    if (data == null) throw new Error("The server answered without a take");
    await notes.begin(data.meetingId, { meetCode, takeId: data.takeId }).catch(reportNoNotes);
    // By then the tab has said that it records, or it is gone.
    setTimeout(release, FOLLOW_MS);
    return { ok: true, ...data };
  } catch (error) {
    release();
    console.error("Could not start recording", error);
    if (!(error instanceof ApiError) || error.code == null) return { ok: false, reason: "offline" };
    if (error.code === "signed_out") return { ok: false, reason: "signed-out" };
    if (error.code === "already_recording") return { ok: false, reason: "already-recording" };
    return { ok: false, reason: "failed" };
  }
}

chrome.runtime.onStartup.addListener(() => void endOpenTakes());
// In this order: the bar then knows that the recording it was cut off from can be continued.
chrome.runtime.onInstalled.addListener(() => void endOpenTakes().then(injectIntoOpenTabs));

/** No recording outlives the browser or this version of the extension, so its end is certain. */
async function endOpenTakes(): Promise<void> {
  for (const takeId of await notes.readOpenTakes()) await endTake(takeId);
}

/** Browsers only run content scripts in pages opened after the extension was installed. */
async function injectIntoOpenTabs(): Promise<void> {
  // An old copy can still connect in the moment before it is cut off. It will not say goodbye.
  for (const port of recorders.keys()) port.disconnect();
  recorders.clear();
  void showState();
  for (const { matches = [], js = [] } of chrome.runtime.getManifest().content_scripts ?? []) {
    // Too late for the script that must run before Meet's own: the bar asks for a reload instead.
    if (js.includes("page.js")) continue;
    for (const { id } of await chrome.tabs.query({ url: matches })) {
      if (id == null) continue;
      await chrome.scripting
        .executeScript({ target: { tabId: id }, files: js })
        .catch((error: unknown) => console.warn("Could not reach an open tab", error));
    }
  }
}
