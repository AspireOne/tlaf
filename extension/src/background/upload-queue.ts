import { settings } from "@tlaf/settings";
import { openDB, type DBSchema } from "idb";

import { base64ToBytes } from "#/shared/base64.ts";

import { api, ApiError } from "./api-client.ts";

import type { Upload, UploadProblem } from "#/shared/messages.ts";

const RETRY_ALARM = "retry-uploads";
/** The shortest that browsers allow. */
const RETRY_ALARM_MINUTES = 0.5;

interface QueueSchema extends DBSchema {
  uploads: { key: number; value: Upload };
}

const database = openDB<QueueSchema>("tlaf", 1, {
  upgrade: (db) => void db.createObjectStore("uploads", { autoIncrement: true }),
});

/**
 * Sends uploads to the server one by one, in order. They wait in IndexedDB, so neither an
 * offline spell nor a restarted browser loses them.
 */
export function createUploadQueue(onProblem: (problem: UploadProblem) => void) {
  let isSending = false;
  let problem: UploadProblem = null;

  function report(next: UploadProblem): void {
    if (next === problem) return;
    problem = next;
    onProblem(problem);
  }

  async function sendAll(): Promise<void> {
    if (isSending) return;
    isSending = true;
    // Wakes this background up again if the browser stops it, or if something is left to send.
    void chrome.alarms.create(RETRY_ALARM, { delayInMinutes: RETRY_ALARM_MINUTES });
    try {
      const db = await database;
      let skippedUntil = 0;
      /** Takes recorded while another account was signed in. They wait until that one is back. */
      const waitingTakes = new Set<number>();
      for (;;) {
        const range = IDBKeyRange.lowerBound(skippedUntil, true);
        const cursor = await db.transaction("uploads").store.openCursor(range);
        if (cursor == null) break;
        const { key, value } = cursor;
        // Once one piece waits, so does the rest of its take: the server needs them in order.
        const result = waitingTakes.has(value.takeId) ? "somebody-elses" : await trySend(value);
        if (result === "somebody-elses") {
          waitingTakes.add(value.takeId);
          skippedUntil = key;
          continue;
        }
        report(result);
        if (result != null) {
          setTimeout(() => void sendAll(), settings.recording.retrySeconds * 1000);
          return;
        }
        await db.delete("uploads", key);
      }
      // Not awaited: an upload added during the wait would find the queue busy and no alarm set.
      if (waitingTakes.size === 0) void chrome.alarms.clear(RETRY_ALARM);
    } finally {
      isSending = false;
    }
  }

  chrome.alarms.onAlarm.addListener(() => void sendAll());

  return {
    async add(upload: Upload): Promise<void> {
      await (await database).add("uploads", upload);
      void sendAll();
    },
    /** Goes on with what an earlier run left behind. */
    resume: () => void sendAll(),
    problem: () => problem,
  };
}

/** Returns what stands in the way, or null once the upload is settled. */
async function trySend(upload: Upload): Promise<UploadProblem | "somebody-elses"> {
  try {
    await send(upload);
    return null;
  } catch (error) {
    if (!(error instanceof ApiError) || error.status >= 500 || error.code == null) return "offline";
    if (error.code === "signed_out") return "signed-out";
    if (error.code === "forbidden") return "somebody-elses";
    // Sending it again cannot help: the meeting was deleted, for example.
    console.error("The server refused an upload", upload.type, error);
    return null;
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
