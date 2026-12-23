import { settings } from "@tlaf/settings";

import { base64ToBytes } from "#/shared/base64.ts";

import { api, ApiError } from "./api-client.ts";
import { createUploadStore } from "./upload-store.ts";

import type { Upload, UploadProblem } from "#/shared/messages.ts";

const RETRY_ALARM = "retry-uploads";
/** The shortest that browsers allow. */
const RETRY_ALARM_MINUTES = 0.5;
/** One failed attempt is a hiccup; people hear about it from the second one. */
const ATTEMPTS_BEFORE_OFFLINE = 2;

type QueueEvents = {
  /** An upload was added or sent, or the problem changed. */
  onChange: () => void;
  /** The server has the whole take. */
  onDelivered: (takeId: number) => void;
  /** The take's meeting was deleted. Its other uploads are dropped as they come up. */
  onDeleted: (takeId: number) => void;
};

/** `settled`: the server has it, or will never take it. */
type Outcome = "settled" | "deleted" | Exclude<UploadProblem, "storage">;

/** Sends uploads to the server one by one, in order, for as long as it takes. */
export function createUploadQueue({ onChange, onDelivered, onDeleted }: QueueEvents) {
  const store = createUploadStore();
  /** Takes recorded while another account was signed in. They wait until that one is back. */
  const waitingTakes = new Set<number>();
  let isSending = false;
  let failedAttempts = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let problem: "offline" | "signed-out" | null = null;

  async function sendAll(): Promise<void> {
    if (isSending) return;
    isSending = true;
    // Wakes this background up again if the browser stops it, or if something is left to send.
    void chrome.alarms.create(RETRY_ALARM, { delayInMinutes: RETRY_ALARM_MINUTES });
    try {
      let skippedUntil = 0;
      const skippedTakes = new Set<number>();
      for (;;) {
        const next = await store.findNext(skippedUntil, skippedTakes);
        if (next == null) break;
        const { key, upload, remove } = next;
        // Once one piece waits, so does the rest of its take: the server needs them in order.
        const outcome = skippedTakes.has(upload.takeId) ? "other-account" : await trySend(upload);
        if (outcome === "other-account") {
          skippedTakes.add(upload.takeId);
          waitingTakes.add(upload.takeId);
          skippedUntil = key;
          continue;
        }
        if (outcome === "offline" || outcome === "signed-out") {
          retryLater(outcome);
          return;
        }
        await remove();
        failedAttempts = 0;
        problem = null;
        waitingTakes.delete(upload.takeId);
        if (outcome === "deleted") onDeleted(upload.takeId);
        else if (upload.type === "finish") onDelivered(upload.takeId);
        onChange();
      }
      problem = null;
      onChange();
      // Not awaited: an upload added during the wait would find the queue busy and no alarm set.
      if (skippedTakes.size === 0) void chrome.alarms.clear(RETRY_ALARM);
    } catch (error) {
      console.error("Sending uploads failed; the alarm tries again", error);
    } finally {
      isSending = false;
    }
  }

  function retryLater(reason: "offline" | "signed-out"): void {
    failedAttempts++;
    if (reason === "signed-out" || failedAttempts >= ATTEMPTS_BEFORE_OFFLINE) problem = reason;
    onChange();
    // Only one: every upload added meanwhile fails as well, and must not start its own.
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => void sendAll(), settings.recording.retrySeconds * 1000);
  }

  chrome.alarms.onAlarm.addListener(({ name }) => {
    if (name === RETRY_ALARM) void store.save().then(sendAll);
  });

  return {
    /** Resolves once saving was tried, see `whenSafe`. */
    async add(upload: Upload): Promise<void> {
      await store.add(upload);
      void sendAll();
      onChange();
    },
    whenSafe: store.whenSafe,
    /** Goes on with what an earlier run left behind. */
    resume: () => void sendAll(),
    /** How many uploads wait, of one take or of all. */
    count: (takeId?: number) => store.count(takeId),
    /** What stands in the way of one take, or of anything. */
    problem(takeId?: number): UploadProblem | null {
      const isWaiting = takeId == null ? waitingTakes.size > 0 : waitingTakes.has(takeId);
      if (store.hasUnsaved() && (problem != null || isWaiting)) return "storage";
      if (problem != null) return problem;
      return isWaiting ? "other-account" : null;
    },
  };
}

async function trySend(upload: Upload): Promise<Outcome> {
  try {
    await send(upload);
    return "settled";
  } catch (error) {
    if (!(error instanceof ApiError) || error.status >= 500) return "offline";
    if (error.code === "signed_out") return "signed-out";
    if (error.code === "forbidden") return "other-account";
    if (error.code === "not_found" || error.code === "audio_deleted") {
      console.warn("The meeting was deleted; dropping its upload", upload.type);
      return "deleted";
    }
    if (error.code === "invalid_request") {
      // Sending it again cannot help.
      console.error("The server refused an upload", upload.type, error);
      return "settled";
    }
    // Something else answered, such as a proxy.
    return "offline";
  }
}

async function send(upload: Upload): Promise<void> {
  const path = { takeId: upload.takeId };
  switch (upload.type) {
    case "audio": {
      const { seq, channel, startMs, samples } = upload;
      await api.PUT("/api/takes/{takeId}/audio/{seq}", {
        params: { path: { ...path, seq }, query: { channel, startMs } },
        headers: { "content-type": "application/octet-stream" },
        body: samples,
        bodySerializer: base64ToBytes,
      });
      return;
    }
    case "activity":
      await api.POST("/api/takes/{takeId}/activity", { params: { path }, body: upload.activity });
      return;
    case "finish":
      await api.POST("/api/takes/{takeId}/finish", { params: { path } });
  }
}
