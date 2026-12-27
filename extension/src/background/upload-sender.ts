import { settings } from "@tlaf/settings";

import { base64ToBytes } from "#/shared/base64.ts";

import { ApiError, createApi, NoAccessError } from "./api-client.ts";

import type { Take, Upload, UploadProblem } from "#/shared/messages.ts";
import type { UploadStore } from "./upload-store.ts";

/** The shortest that browsers allow. */
const RETRY_ALARM_MINUTES = 0.5;
/** One failed attempt is a hiccup; people hear about it from the second one. */
const ATTEMPTS_BEFORE_OFFLINE = 2;

export type UploadEvents = {
  /** An upload was added or sent, or the problem changed. */
  onChange: () => void;
  /** The server knows now about a take that began without it. The rest waits for this. */
  onStarted: (take: Take, meetingId: string) => Promise<void>;
  /** The server has the whole take. */
  onDelivered: (take: Take) => void;
  /** The take's meeting was deleted. Its other uploads are dropped as they come up. */
  onDeleted: (take: Take) => void;
  /** The server had the whole take, and threw it away because it was too short. */
  onDiscarded: (take: Take) => void;
};

/** What keeps everything from being sent, whatever take it belongs to. */
type Blockage = "offline" | "signed-out" | "no-access";

/** `settled`: the server has it, or will never take it. */
type Outcome = "settled" | "deleted" | "discarded" | "other-account" | Blockage;

type Options = UploadEvents & {
  server: string;
  store: UploadStore;
  /** Goes off when it is time to try again, even if the browser stopped the background. */
  retryAlarm: string;
};

export type UploadSender = ReturnType<typeof createUploadSender>;

/** Sends the uploads for one server one by one, in order, for as long as it takes. */
export function createUploadSender(options: Options) {
  const { server, store, retryAlarm, onChange, onDelivered, onDeleted, onDiscarded } = options;
  /** Takes recorded while another account was signed in. They wait until that one is back. */
  let waitingTakes = new Set<number>();
  let isSending = false;
  let failedAttempts = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let problem: Blockage | null = null;

  async function sendAll(): Promise<void> {
    if (isSending) return;
    isSending = true;
    // Wakes this background up again if the browser stops it, or if something is left to send.
    void chrome.alarms.create(retryAlarm, { delayInMinutes: RETRY_ALARM_MINUTES });
    try {
      let skippedUntil = 0;
      const skippedTakes = new Set<number>();
      for (;;) {
        const next = await store.findNext(server, skippedUntil, skippedTakes);
        if (next == null) break;
        const { key, upload, remove } = next;
        // Once one piece waits, so does the rest of its take: the server needs them in order.
        const outcome = skippedTakes.has(upload.takeId)
          ? "other-account"
          : await trySend(upload, options);
        if (outcome === "other-account") {
          skippedTakes.add(upload.takeId);
          waitingTakes.add(upload.takeId);
          skippedUntil = key;
          continue;
        }
        if (outcome !== "settled" && outcome !== "deleted" && outcome !== "discarded") {
          retryLater(outcome);
          return;
        }
        await remove();
        failedAttempts = 0;
        problem = null;
        waitingTakes.delete(upload.takeId);
        if (outcome === "deleted") onDeleted(upload);
        else if (outcome === "discarded") onDiscarded(upload);
        else if (upload.type === "finish") onDelivered(upload);
        onChange();
      }
      problem = null;
      waitingTakes = skippedTakes;
      onChange();
      // Not awaited: an upload added during the wait would find the queue busy and no alarm set.
      if (skippedTakes.size === 0) void chrome.alarms.clear(retryAlarm);
    } catch (error) {
      console.error("Sending uploads failed; the alarm tries again", error);
    } finally {
      isSending = false;
    }
  }

  function retryLater(reason: Blockage): void {
    failedAttempts++;
    if (reason !== "offline" || failedAttempts >= ATTEMPTS_BEFORE_OFFLINE) problem = reason;
    onChange();
    // Only one: every upload added meanwhile fails as well, and must not start its own.
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => void sendAll(), settings.recording.retrySeconds * 1000);
  }

  return {
    send: () => void sendAll(),
    /** Says so from the first attempt on. */
    expectOffline(): void {
      problem ??= "offline";
    },
    /** What stands in the way of one take, or of anything. */
    problem(takeId?: number): UploadProblem | null {
      const isWaiting = takeId == null ? waitingTakes.size > 0 : waitingTakes.has(takeId);
      if (store.hasUnsaved(server) && (problem != null || isWaiting)) return "storage";
      if (problem != null) return problem;
      return isWaiting ? "other-account" : null;
    },
  };
}

async function trySend(upload: Upload, options: Options): Promise<Outcome> {
  try {
    return await send(upload, options);
  } catch (error) {
    if (error instanceof NoAccessError) return "no-access";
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

async function send(
  upload: Upload,
  { store, onStarted }: Options,
): Promise<"settled" | "discarded"> {
  const api = createApi(upload.server);
  const path = { takeId: upload.takeId };
  switch (upload.type) {
    case "start": {
      const { takeId, meetCode, title, startedAt, userId } = upload;
      const isOver = await store.hasEnd(takeId);
      const tell = () => {
        // The clock may have been set back since.
        const ageMs = Math.max(0, Date.now() - startedAt);
        const late = { ageMs, isOver, userId };
        return api.POST("/api/recordings", { body: { takeId, meetCode, title, late } });
      };
      const sentAt = performance.now();
      let { data } = await tell();
      // The age was out of date by the time a server that hung read it. This corrects it.
      if (performance.now() - sentAt > settings.recording.startAnswerSeconds * 1000) {
        ({ data } = await tell());
      }
      if (data == null) throw new Error("The server answered without a meeting");
      await onStarted(upload, data.meetingId);
      return "settled";
    }
    case "audio": {
      const { seq, channel, startMs, samples } = upload;
      await api.PUT("/api/takes/{takeId}/audio/{seq}", {
        params: { path: { ...path, seq }, query: { channel, startMs } },
        headers: { "content-type": "application/octet-stream" },
        body: samples,
        bodySerializer: base64ToBytes,
      });
      return "settled";
    }
    case "activity":
      await api.POST("/api/takes/{takeId}/activity", { params: { path }, body: upload.activity });
      return "settled";
    case "finish": {
      const { data } = await api.POST("/api/takes/{takeId}/finish", { params: { path } });
      return data?.discarded === true ? "discarded" : "settled";
    }
  }
}
