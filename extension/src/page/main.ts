// Runs inside Meet's page, before Meet's own scripts.
import { settings } from "@tlaf/settings";

import { listenAcross, sendAcross, type PageEvent } from "#/shared/messages.ts";

import { isInCall, watchMeetAudio } from "./meet-audio.ts";
import { startRecorder, type Recorder } from "./recorder.ts";

const CALL_CHECK_MS = 1000;
const { callEndGraceSeconds } = settings.recording;

const emit = (event: PageEvent) => sendAcross("from-page", event);

watchMeetAudio();

let recorder: Recorder | null = null;
let isStarting = false;
let inCall = false;
let lastInCallAt = -Infinity;

listenAcross("to-page", ({ type }) => {
  if (type === "start") void start();
  else stop();
});

async function start(): Promise<void> {
  if (recorder != null || isStarting) return;
  isStarting = true;
  try {
    recorder = await startRecorder(emit);
    emit({ type: "started" });
    // The call may have ended meanwhile.
    if (!inCall) stop();
  } catch (error) {
    emit({ type: "start-failed", message: String(error) });
  } finally {
    isStarting = false;
  }
}

function stop(): void {
  if (recorder == null) return;
  recorder.stop();
  recorder = null;
  emit({ type: "stopped" });
}

// Closing the tab is the usual way to end a recording.
window.addEventListener("pagehide", stop);

setInterval(() => {
  const now = performance.now();
  if (isInCall()) lastInCallAt = now;
  // Meet reconnects by itself after a short network failure. That is not the end of the call.
  const next = lastInCallAt === now || (inCall && now - lastInCallAt < callEndGraceSeconds * 1000);
  if (next === inCall) return;
  inCall = next;
  emit({ type: "call", inCall });
  if (!inCall) stop();
}, CALL_CHECK_MS);
