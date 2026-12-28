import { settings } from "@tlaf/settings";

import { isFirefox } from "#/shared/browser.ts";
import {
  RECORDER_PORT,
  type BackgroundMessage,
  type BackgroundRequest,
  type ConnectionRequest,
  type ConnectionState,
  type ConnectReply,
  type RecorderMessage,
  type StartReply,
  type StartRequest,
  type Take,
  type Upload,
} from "#/shared/messages.ts";
import { hasAccess } from "#/shared/server-address.ts";
import {
  forgetAccount,
  isSessionKnown,
  readServer,
  readUserId,
  rememberSession,
  saveAccount,
} from "#/shared/storage.ts";

import { ApiError, createApi, NoAccessError, startTake } from "./api-client.ts";
import {
  checkServer,
  connect,
  disconnect,
  findServerIn,
  registerAppScript,
  releaseAccess,
  runAppScript,
  runInOpenTabs,
} from "./connection.ts";
import { createNotesWatch } from "./notes-watch.ts";
import { notifyAboutNotes, notifySignedOut } from "./notifications.ts";
import { showOnToolbar } from "./toolbar.ts";
import { holdUpdatesDuringCalls } from "./updates.ts";
import { createUploadQueue } from "./upload-queue.ts";

/** A Meet tab that records, or whose recording is still being sent. */
type Recorder = Take & { meetCode: string; isRecording: boolean };

/** Calls whose recording is just starting: where, and in which tab. */
const starting = new Map<string, { server: string; tabId: number | undefined }>();
const FOLLOW_MS = 2000;

const recorders = new Map<chrome.runtime.Port, Recorder>();

const queue = createUploadQueue({
  onChange: () => void showState(),
  onStarted: ({ takeId }, meetingId) => notes.file(takeId, meetingId).catch(reportNoNotes),
  onDelivered: ({ takeId }) => tell(takeId, { type: "delivered" }),
  onDeleted: (take) => void forgetTake(take, "deleted"),
  onDiscarded: (take) => void forgetTake(take, "discarded"),
});
const notes = createNotesWatch({
  isDelivered: async ({ takeId }) => (await queue.count(takeId)) === 0,
  onFinished: (finished) => void notifyAboutNotes(finished),
  onForgotten: (server) => void releaseIfUnused(server),
});

const earlierTakesEnded = endEarlierTakes().catch((error: unknown) =>
  console.error("Could not end the recordings of an earlier session", error),
);
// In this order: the start of a recording tells the server whether it is over.
void earlierTakesEnded.then(() => queue.resume());
void notes.resume();
void showState();
holdUpdatesDuringCalls();

/** Its meeting is gone, so nothing is sent or asked for it anymore. */
async function forgetTake(
  { server, takeId }: Take,
  reason: "deleted" | "discarded",
): Promise<void> {
  tell(takeId, { type: reason });
  await notes.forgetWhere((take) => take.takeId === takeId);
  // Called for every upload that is dropped. Only after the last one is the server unused.
  await releaseIfUnused(server);
}

/** Tells the tab, if it is still there. */
function tell(takeId: number, message: BackgroundMessage): void {
  for (const [port, recorder] of recorders) {
    if (recorder.takeId === takeId) port.postMessage(message);
  }
}

async function showState(): Promise<void> {
  for (const take of recorders.values()) {
    const waiting = await queue.count(take.takeId);
    tell(take.takeId, { type: "uploads", waiting, problem: queue.problem(take) });
  }
  const waiting = await queue.count();
  const server = await readServer();
  const isAllowed = server != null && (await hasAccess(server));
  // Read after the waits, or an older state could be shown last.
  const isRecording = [...recorders.values()].some((recorder) => recorder.isRecording);
  const troubles = queue.troubles();
  const trouble = troubles[0] ?? null;
  await showOnToolbar({ server, isAllowed, isRecording, waiting, trouble });
  await notifySignedOut(
    troubles.filter(({ problem }) => problem === "signed-out").map((signedOut) => signedOut.server),
  );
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
    if (recorder?.isRecording === true) void endTake(recorder);
    else void showState();
  });
});

async function follow(port: chrome.runtime.Port, recorder: Recorder): Promise<void> {
  recorders.set(port, recorder);
  const { takeId, isRecording } = recorder;
  // The last upload may have left while this background was being restarted.
  if (!isRecording && (await queue.count(takeId)) === 0) tell(takeId, { type: "delivered" });
  await showState();
}

async function accept(port: chrome.runtime.Port, upload: Upload): Promise<void> {
  const recorder = recorders.get(port);
  if (upload.type === "finish") {
    if (recorder != null) recorder.isRecording = false;
    await endTake(upload);
  } else {
    await queue.add(upload);
  }
  // Until then the tab keeps its copy, because this script can be stopped at any moment.
  await queue.whenSafe(upload);
  if (recorders.has(port)) port.postMessage({ type: "accepted" } satisfies BackgroundMessage);
}

async function endTake({ server, takeId }: Take, finish?: Upload): Promise<void> {
  await queue.add(finish ?? { type: "finish", server, takeId });
  await notes.end(takeId).catch(reportNoNotes);
}

/** The recording matters more than the message that its notes are ready. */
const reportNoNotes = (error: unknown) =>
  console.error("Nobody will be told when the notes are ready", error);

const FAILED = { ok: false, reason: "failed" } as const;

/** Replies in any case: without an answer, the sender waits until the browser stops this script. */
async function answer<Reply>(
  { type }: BackgroundRequest,
  work: Promise<Reply>,
  { reply, onFailure }: { reply: (response: Reply) => void; onFailure: Reply },
): Promise<void> {
  reply(
    await work.catch((error: unknown) => {
      console.error("Could not do what was asked", type, error);
      return onFailure;
    }),
  );
}

chrome.runtime.onMessage.addListener((request: BackgroundRequest, { tab, origin }, reply) => {
  switch (request.type) {
    case "open-app":
      void openApp(request.path, request.server);
      return false;
    case "open-connection":
      void chrome.runtime.openOptionsPage();
      return false;
    case "check-account":
      void checkAccount(request.hasChanged);
      return false;
    case "start-recording":
      void answer(request, startRecording(request, tab?.id), { reply, onFailure: FAILED });
      break;
    case "read-connection":
      // Meet's tabs also run a part of the extension. Nothing there may see or redirect recordings.
      if (origin !== location.origin) return false;
      void answer(request, readConnection(), { reply, onFailure: null });
      break;
    case "connect":
    case "disconnect":
    case "discard":
      if (origin !== location.origin) return false;
      void answer(request, queueChange(request), { reply, onFailure: FAILED });
  }
  // Keeps the channel open for the reply.
  return true;
});

chrome.action.onClicked.addListener((tab) => void openWhatHelps(tab));

/** The app, unless something can only be seen or solved on the extension's own page. */
async function openWhatHelps({ id }: chrome.tabs.Tab): Promise<void> {
  // In the app already: people want to connect to it, or to see the connection.
  const shown = id == null ? null : await findServerIn(id);
  if (shown != null) {
    const query = new URLSearchParams({ server: shown }).toString();
    const page = `${settings.extension.connectionPage}?${query}`;
    await chrome.tabs.create({ url: chrome.runtime.getURL(page) });
    return;
  }
  const server = await readServer();
  const isAllowed = server != null && (await hasAccess(server));
  const isOtherInTrouble = queue.troubles().some((trouble) => trouble.server !== server);
  if (isAllowed && !isOtherInTrouble) await openApp("/");
  else await chrome.runtime.openOptionsPage();
}

async function openApp(path: string, server?: string): Promise<void> {
  const base = server ?? (await readServer());
  if (base == null) await chrome.runtime.openOptionsPage();
  else await chrome.tabs.create({ url: new URL(path, base).href });
}

/** The last change of the connection. They come one after another, from however many tabs. */
let lastChange: Promise<unknown> = Promise.resolve();

type ConnectionChange = Exclude<ConnectionRequest, { type: "read-connection" }>;

function queueChange(request: ConnectionChange) {
  const change = lastChange.then(() => manageConnection(request));
  // Whoever asked hears about a failure. The next change must not.
  lastChange = change.catch(() => undefined);
  return change;
}

async function manageConnection(request: ConnectionChange): Promise<ConnectReply | undefined> {
  const before = await readServer();
  let reply: ConnectReply | undefined;
  switch (request.type) {
    case "connect":
      reply = await connect(request.server);
      // Unless it is one now, it need not be reached.
      await releaseIfUnused(request.server);
      break;
    case "disconnect":
      await disconnect();
      break;
    case "discard":
      // People may have gone back to it since they were asked.
      if (request.server === before || isRecordingTo(request.server)) break;
      await queue.discard(request.server);
      await notes.forgetWhere(({ server }) => server === request.server);
      for (const recorder of recorders.values()) {
        if (recorder.server === request.server) tell(recorder.takeId, { type: "deleted" });
      }
      await releaseIfUnused(request.server);
  }
  if (before != null) await releaseIfUnused(before);
  await showState();
  return reply;
}

async function readConnection(): Promise<ConnectionState> {
  const server = await readServer();
  const others = (await queue.servers()).filter((other) => other !== server);
  const troubles = queue.troubles();
  return {
    connected: server == null ? null : { server, status: await checkServer(server) },
    backlogs: others.map((other) => ({
      server: other,
      problem: troubles.find((trouble) => trouble.server === other)?.problem ?? null,
      isRecording: isRecordingTo(other),
    })),
  };
}

/** Finds out who is signed in. `hasChanged`: surely not who was, even if the server cannot tell. */
async function checkAccount(hasChanged: boolean): Promise<void> {
  const server = await readServer();
  if (server == null) return;
  if (hasChanged) await forgetAccount(server);
  await checkServer(server);
}

const isRecordingTo = (server: string) =>
  [...recorders.values()].some((recorder) => recorder.isRecording && recorder.server === server);

const releaseIfUnused = async (server: string) =>
  releaseAccess(server, [
    ...[...starting.values(), ...recorders.values()].map((recording) => recording.server),
    ...(await queue.servers()),
    ...(await notes.servers()),
  ]);

// Also when people change it in the browser's settings.
chrome.permissions.onRemoved.addListener(() => void showState());
chrome.permissions.onAdded.addListener(() => void useNewAccess());

async function useNewAccess(): Promise<void> {
  await queue.resume();
  const server = await readServer();
  if (server != null) await runAppScript(server);
  await showState();
}

async function startRecording(
  { meetCode, title }: StartRequest,
  tabId: number | undefined,
): Promise<StartReply> {
  const server = await readServer();
  if (server == null) return { ok: false, reason: "not-connected" };
  // The server would take a second tab of ours for the same recorder after a reload.
  const isRecordedElsewhere = [...recorders].some(
    ([port, recorder]) =>
      recorder.isRecording && recorder.meetCode === meetCode && port.sender?.tab?.id !== tabId,
  );
  const other = starting.get(meetCode);
  if (isRecordedElsewhere || (other != null && other.tabId !== tabId)) {
    return { ok: false, reason: "already-recording-here" };
  }
  const take = { server, takeId: createTakeId() };
  const attempt = { server, tabId };
  starting.set(meetCode, attempt);
  const release = () => {
    // Not a later attempt of the same tab.
    if (starting.get(meetCode) === attempt) starting.delete(meetCode);
  };
  let start: Upload | null = null;
  let meetingId: string | null = null;
  try {
    const api = createApi(server, settings.recording.startAnswerSeconds);
    const body = { takeId: take.takeId, meetCode, title, late: null };
    const started = await startTake(api, body);
    ({ meetingId } = started);
    void saveAccount({ server, userId: started.userId }).catch((error: unknown) =>
      console.error("Could not remember who is signed in", error),
    );
  } catch (error) {
    const reason = readRefusal(error);
    if (reason != null) {
      release();
      console.error("Could not start recording", error);
      return { ok: false, reason };
    }
    const userId = await readUserId(server).catch((unreadable: unknown) => {
      release();
      throw unreadable;
    });
    if (userId == null) {
      release();
      console.error("Not recording: the server does not answer, and nobody is signed in", error);
      return { ok: false, reason: "unknown-account" };
    }
    console.warn("Recording without the server, which does not answer", error);
    start = { type: "start", ...take, meetCode, title, startedAt: Date.now(), userId };
  }
  await notes.begin({ take, meetingId }).catch(reportNoNotes);
  // By then the tab has said that it records, or it is gone.
  setTimeout(release, FOLLOW_MS);
  return { ok: true, ...take, start };
}

/** Why the server does not want the recording, or null when it was not the server who answered. */
function readRefusal(error: unknown): Extract<StartReply, { ok: false }>["reason"] | null {
  if (error instanceof NoAccessError) return "no-access";
  if (!(error instanceof ApiError) || error.code == null) return null;
  if (error.code === "signed_out") return "signed-out";
  if (error.code === "already_recording") return "already-recording";
  return "failed";
}

/** Random, so that no two browsers ever choose the same. 48 bits are safe in a JavaScript number. */
function createTakeId(): number {
  const [high = 0, low = 0] = crypto.getRandomValues(new Uint32Array(2));
  return (high % 2 ** 16) * 2 ** 32 + low;
}

// Only so that the browser runs this script when it starts, which ends the earlier recordings.
chrome.runtime.onStartup.addListener(() => undefined);
// In this order: the old recording has ended before the bar offers a new one.
chrome.runtime.onInstalled.addListener(({ reason }) => {
  void earlierTakesEnded.then(endOpenTakes).then(joinOpenTabs);
  // Recording needs a server first.
  if (reason === "install") void chrome.runtime.openOptionsPage();
});

/** The first run since the browser started ends what a crash left open. Later ones must not: the
 * browser stops and restarts this script in the middle of a recording. */
async function endEarlierTakes(): Promise<void> {
  if (await isSessionKnown()) return;
  await endOpenTakes();
  await rememberSession();
}

/** No recording outlives the browser or this version of the extension, so its end is certain. */
async function endOpenTakes(): Promise<void> {
  for (const take of await notes.readOpenTakes()) await endTake(take);
}

/** Only Firefox runs content scripts in pages opened before the extension was installed. */
async function joinOpenTabs(): Promise<void> {
  // An old copy can still connect in the moment before it is cut off. It will not say goodbye.
  for (const port of recorders.keys()) port.disconnect();
  recorders.clear();
  void showState();
  for (const { matches = [], js = [] } of chrome.runtime.getManifest().content_scripts ?? []) {
    // Too late for the script that must run before Meet's own: the bar asks for a reload instead.
    if (!isFirefox && !js.includes("page.js")) await runInOpenTabs(matches, js);
  }
  const server = await readServer();
  if (server == null) return;
  await registerAppScript(server);
  await runAppScript(server);
  // Finds out who is signed in, which an earlier version did not remember.
  await checkAccount(false);
}
