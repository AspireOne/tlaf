// Runs inside Meet's page, before Meet's own scripts.
import { onWindowMessage, postToWindow, type PageEvent } from "#/shared/messages.ts";

import { isInCall, watchMeetAudio } from "./meet-audio.ts";
import { startRecorder, type Recorder } from "./recorder.ts";

const CALL_CHECK_MS = 1000;
/** Meet reconnects by itself after a short network failure. That is not the end of the call. */
const CALL_END_GRACE_CHECKS = 5;

const emit = (event: PageEvent) => postToWindow("from-page", event);

watchMeetAudio();

let recorder: Promise<Recorder> | null = null;

onWindowMessage("to-page", ({ type }) => {
  if (type === "start") start();
  else void stop();
});

function start(): void {
  if (recorder != null) return;
  recorder = startRecorder(emit);
  recorder.then(
    () => emit({ type: "started" }),
    (error: unknown) => {
      recorder = null;
      emit({ type: "start-failed", message: String(error) });
    },
  );
}

async function stop(): Promise<void> {
  const current = recorder;
  recorder = null;
  await (await current)?.stop();
  emit({ type: "stopped" });
}

let inCall = false;
let missedChecks = 0;
setInterval(() => {
  missedChecks = isInCall() ? 0 : missedChecks + 1;
  const next = missedChecks === 0 || (inCall && missedChecks < CALL_END_GRACE_CHECKS);
  if (next === inCall) return;
  inCall = next;
  emit({ type: "call", inCall });
  if (!inCall && recorder != null) void stop();
}, CALL_CHECK_MS);
