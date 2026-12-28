// Runs inside Meet's page, before Meet's own scripts.
import { settings } from "@tlaf/settings";

import { readMeetCode } from "#/shared/meet-code.ts";
import { listenAcross, sendAcross, type PageEvent } from "#/shared/messages.ts";

import { isInCall, watchMeetAudio } from "./meet-audio.ts";
import { startRecorder, type Recorder } from "./recorder.ts";

/** Often enough to seem immediate to whoever hangs up. */
const CALL_CHECK_MS = 250;
const { callEndGraceSeconds } = settings.recording;

const emit = (event: PageEvent) => sendAcross("from-page", event);

let recorder: Recorder | null = null;
let isStarting = false;
/** The call this tab is in. */
let meetCode: string | null = null;
let lastInCallAt = -Infinity;
/** Until a call that has vanished counts as over. */
let secondsLeft: number | null = null;

async function start(): Promise<void> {
  if (recorder != null || isStarting) return;
  isStarting = true;
  const startedIn = meetCode;
  try {
    recorder = await startRecorder(emit);
    emit({ type: "started" });
    // The call may have ended meanwhile.
    if (meetCode == null || meetCode !== startedIn) stop();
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

function checkCall(): void {
  const now = performance.now();
  let next = isInCall() ? readMeetCode(window.location) : null;
  const isHere = next != null;
  if (next != null) lastInCallAt = now;
  // Meet reconnects by itself after a short network failure. That is not the end of the call.
  else if (now - lastInCallAt < callEndGraceSeconds * 1000) next = meetCode;
  const leftMs = callEndGraceSeconds * 1000 - (now - lastInCallAt);
  const nextLeft = isHere || next == null ? null : Math.ceil(leftMs / 1000);
  if (nextLeft !== secondsLeft) emit({ type: "vanished", secondsLeft: nextLeft });
  secondsLeft = nextLeft;
  if (next === meetCode) return;
  // Also when one call follows another without a pause: each is a meeting of its own.
  stop();
  meetCode = next;
  emit({ type: "call", meetCode });
}

/** Marks the page that a copy of this script has. */
const PRESENT = "tlafRecorder";

// Firefox also runs this in pages that were open before the extension. Too late to have seen the
// call's audio, or next to an older copy that has: without an answer, the bar asks for a reload.
if (document.readyState === "loading" && !(PRESENT in window)) {
  Object.defineProperty(window, PRESENT, { value: true });
  watchMeetAudio();
  listenAcross("to-page", ({ type }) => {
    switch (type) {
      case "hello":
        emit({ type: "hello", version: settings.extension.version });
        emit({ type: "call", meetCode });
        return;
      case "start":
        void start();
        return;
      case "stop":
        stop();
    }
  });
  // Closing the tab is the usual way to end a recording. Firefox cuts off the script that runs at
  // that moment, but only one: what the first of these did not finish, the second does.
  window.addEventListener("pagehide", () => stop());
  window.addEventListener("pagehide", () => stop());
  setInterval(checkCall, CALL_CHECK_MS);
}
