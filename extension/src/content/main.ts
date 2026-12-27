// Runs next to Meet's page: shows the bar and carries the recording to the background.
import { settings } from "@tlaf/settings";

import { samplesToBase64 } from "#/shared/base64.ts";
import {
  listenAcross,
  sendAcross,
  sendToBackground,
  type BackgroundMessage,
  type BackgroundRequest,
  type PageEvent,
  type SoundTrouble,
  type StartReply,
  type Take,
  type UploadProblem,
} from "#/shared/messages.ts";
import {
  readAwaitedMeetings,
  readPlacement,
  readServer,
  savePlacement,
  watchServer,
  watchMeeting,
} from "#/shared/storage.ts";

import { openBackgroundLink, type BackgroundLink } from "./background-link.ts";
import { readMeetingTitle } from "./meeting-title.ts";
import { createWidget } from "./widget.ts";

import type { View } from "./views.ts";

type Recording = {
  take: Take;
  link: BackgroundLink;
  nextSeq: number;
  uploadProblem: UploadProblem | null;
  soundTrouble: SoundTrouble | null;
  isCallVanished: boolean;
  /** The most uploads that waited after the end. */
  uploadsAtEnd: number;
};

/** The call this tab is in. */
let meetCode: string | null = null;
let isStarting = false;
let running: Recording | null = null;
/** The finished recording whose fate the bar shows. */
let shown: Recording | null = null;

const open = (request: BackgroundRequest) =>
  void sendToBackground(request).catch((error: unknown) => {
    console.error("Tl;Af could not open a page:", error);
    widget.show({ view: "failed", reason: "interrupted" });
  });

/** On the server of the recording that the bar shows, if any. */
const openApp = (path: string) =>
  open({ type: "open-app", path, server: (running ?? shown)?.take.server });

const widget = createWidget({
  onStart: () => void start(),
  onStop() {
    sendAcross("to-page", { type: "stop" });
    // The page has answered by now, unless something went wrong there.
    endRecording();
  },
  onOpenMeeting: (meetingId) => openApp(`/meetings/${meetingId}`),
  onSignIn: () => openApp("/"),
  onConnect: () => open({ type: "open-connection" }),
  onReload: () => window.location.reload(),
  onClose() {
    shown = null;
    // Whoever ended a recording in the middle of a call can start again.
    showCall();
  },
  onPlace: (placement) =>
    void savePlacement(placement).catch((error: unknown) => {
      console.error("Tl;Af could not remember where the bar is:", error);
    }),
});
void readPlacement().then((placement) => widget.place(placement));

const listening = new AbortController();

/**
 * After the extension is updated or reloaded, a new copy of this script joins the page, and the
 * old one, cut off from the extension, makes room for it.
 */
const REPLACED = "tlaf-replaced";
document.dispatchEvent(new Event(REPLACED));
document.addEventListener(
  REPLACED,
  () => {
    if (running != null) sendAcross("to-page", { type: "stop" });
    listening.abort();
    widget.remove();
  },
  { once: true },
);

async function start(): Promise<void> {
  const code = meetCode;
  if (code == null || running != null || isStarting) return;
  isStarting = true;
  widget.show({ view: "starting" });
  const title = readMeetingTitle(document.title, code);
  const reply = await sendToBackground<StartReply>({
    ...{ type: "start-recording", meetCode: code, title },
  }).catch((error: unknown) => {
    console.error("Tl;Af could not ask its background:", error);
    return { ok: false, reason: "interrupted" } as const;
  });
  isStarting = false;

  if (!reply.ok) {
    if (meetCode === code) widget.show({ view: "failed", reason: reply.reason });
    else showCall();
    return;
  }
  running = follow(code, reply);
  if (reply.start != null) running.link.upload(reply.start);
  // The call can end while the server is answering, or another one begin.
  if (meetCode === code) sendAcross("to-page", { type: "start" });
  else {
    endRecording();
    showCall();
  }
}

function follow(code: string, { server, takeId }: Take) {
  const take = { server, takeId };
  const link = openBackgroundLink(
    { ...take, meetCode: code },
    { onMessage: (message) => onNews(recording, message), onLost: () => onLost(recording) },
  );
  const recording: Recording = {
    ...{ take, link, nextSeq: 0, uploadsAtEnd: 0 },
    ...{ uploadProblem: null, soundTrouble: null, isCallVanished: false },
  };
  return recording;
}

/** The background tells how the recording is getting to the server. */
function onNews(
  recording: Recording,
  message: Exclude<BackgroundMessage, { type: "accepted" }>,
): void {
  switch (message.type) {
    case "uploads":
      recording.uploadProblem = message.problem;
      recording.uploadsAtEnd = Math.max(recording.uploadsAtEnd, message.waiting);
      if (recording === running) showTrouble(recording);
      if (recording !== shown) return;
      widget.showProgress(1 - message.waiting / Math.max(1, recording.uploadsAtEnd));
      widget.show({ view: "uploading", problem: message.problem });
      return;
    case "delivered":
      recording.link.close();
      if (recording === shown) showNotes(recording);
      return;
    case "deleted":
      recording.link.close();
      if (recording === running) {
        running = null;
        sendAcross("to-page", { type: "stop" });
        widget.show({ view: "failed", reason: "meeting-deleted" });
      } else if (recording === shown) {
        shown = null;
        widget.show({ view: "hidden" });
        showCall();
      }
      return;
    case "discarded":
      recording.link.close();
      if (recording !== shown) return;
      shown = null;
      widget.show({ view: "discarded", isInCall: meetCode != null });
  }
}

function onLost(recording: Recording): void {
  if (recording === running) {
    running = null;
    sendAcross("to-page", { type: "stop" });
    widget.show({ view: "failed", reason: "interrupted" });
  } else if (recording === shown) {
    // What was saved goes on without this page.
    shown = null;
    widget.show({ view: "hidden" });
  }
}

function showTrouble({ uploadProblem, soundTrouble, isCallVanished }: Recording): void {
  // Until the first sound arrives, the bar says that the recording is starting.
  if (widget.current().view !== "recording") return;
  const trouble = isCallVanished ? "call-vanished" : (uploadProblem ?? soundTrouble);
  widget.show({ view: "recording", trouble });
}

function showNotes(recording: Recording): void {
  void watchMeeting(recording.take.takeId, (meeting) => {
    const { meetingId, stage } = meeting ?? { meetingId: null, stage: "transcribing" };
    if (recording === shown) widget.show({ view: "notes", meetingId, stage });
  }).catch((error: unknown) => console.error("Tl;Af cannot follow the notes:", error));
}

/** Offers to record the call this tab is in, if it is in one. */
function showCall(): void {
  const code = meetCode;
  if (code == null) {
    // After the call, the finished recording stays.
    if (shown == null) widget.show({ view: "hidden" });
    return;
  }
  shown = null;
  void describeCall(code)
    // Starting will say what is wrong.
    .catch((): View => ({ view: "ready", isContinuing: false }))
    .then((view) => {
      if (code === meetCode && running == null && !isStarting) widget.show(view);
    });
}

async function describeCall(code: string): Promise<View> {
  const server = await readServer();
  if (server == null) return { view: "not-connected" };
  return { view: "ready", isContinuing: await wasRecordedJustNow(code, server) };
}

/** Whether recording it again continues the same meeting. */
async function wasRecordedJustNow(code: string, server: string): Promise<boolean> {
  const latestEnd = Date.now() - settings.recording.resumeWithinMinutes * 60_000;
  return (await readAwaitedMeetings()).some(
    ({ meetCode: recorded, take, endedAt }) =>
      recorded === code && take.server === server && endedAt != null && endedAt > latestEnd,
  );
}

watchServer(() => {
  // Neither a recording nor what the bar says after one depends on it.
  if (meetCode != null && running == null && shown == null && !isStarting) showCall();
});

function endRecording(): void {
  if (running == null) return;
  running.link.upload({ type: "finish", ...running.take });
  shown = running;
  shown.uploadsAtEnd = 0;
  running = null;
  widget.showProgress(0);
  widget.show({ view: "uploading", problem: shown.uploadProblem });
}

/** Of the script inside Meet's page; null when there is none. */
let pageVersion: string | null = null;
/** Otherwise the page is older than this version of the extension, and has to be loaded again. */
const isPageCurrent = () => pageVersion === settings.extension.version;

function onPageEvent(event: PageEvent): void {
  switch (event.type) {
    case "hello":
      pageVersion = event.version;
      return;
    case "call":
      if (!isPageCurrent()) return;
      ({ meetCode } = event);
      if (running == null && !isStarting) showCall();
      return;
    case "vanished":
      if (running == null) return;
      running.isCallVanished = event.secondsLeft != null;
      if (event.secondsLeft != null) widget.showCountdown(event.secondsLeft);
      showTrouble(running);
      return;
    case "started":
      widget.showPulse(0, 0);
      if (running != null) {
        widget.show({ view: "recording", trouble: running.uploadProblem });
      }
      return;
    case "start-failed":
      console.error("Tl;Af could not record:", event.message);
      endRecording();
      shown = null;
      widget.show({ view: "failed", reason: "failed" });
      return;
    case "audio": {
      if (running == null) return;
      const { channel, startMs, samples } = event.piece;
      const { take } = running;
      const seq = running.nextSeq++;
      running.link.upload({
        ...{ type: "audio", ...take, seq, channel, startMs },
        samples: samplesToBase64(samples),
      });
      return;
    }
    case "activity":
      running?.link.upload({
        ...{ type: "activity", ...running.take, activity: event.activity },
      });
      return;
    case "pulse":
      widget.showPulse(event.elapsedMs, event.peak);
      if (running == null) return;
      running.soundTrouble = event.trouble;
      showTrouble(running);
      return;
    case "stopped":
      endRecording();
  }
}

listenAcross("from-page", onPageEvent, listening.signal);
sendAcross("to-page", { type: "hello" });
if (!isPageCurrent()) {
  listening.abort();
  widget.show({ view: "failed", reason: "outdated-page" });
}

// People sign in or allow access in another tab. When they are back, the button should simply work.
document.addEventListener("visibilitychange", () => {
  const current = widget.current();
  if (document.hidden || current.view !== "failed") return;
  if (current.reason === "signed-out" || current.reason === "no-access") showCall();
});
