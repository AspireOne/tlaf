import { spawn } from "node:child_process";
import { once } from "node:events";
import { rename } from "node:fs/promises";

import { settings } from "@tlaf/settings";

import { createWindow } from "#/features/meetings/pcm.ts";

import type { AudioFiles } from "#/features/meetings/audio-files.ts";
import type { Database } from "#/shared/db/schema.ts";
import type { Kysely } from "kysely";

/** Mixed piece by piece: two hours of audio at once would take hundreds of megabytes. */
const WINDOW_MS = 30_000;

/** Joins all channels into the one recording people play back. */
export function createMixHandler(db: Kysely<Database>, audioFiles: AudioFiles) {
  return async (meetingId: string, signal: AbortSignal): Promise<void> => {
    // One mix runs at a time, so an endless one would keep everybody else's waiting.
    const timeout = AbortSignal.timeout(settings.playback.timeoutMinutes * 60_000);
    const failure = new AbortController();
    const stop = AbortSignal.any([signal, timeout, failure.signal]);
    const chunks = await db
      .selectFrom("audioChunk")
      .selectAll()
      .where("meetingId", "=", meetingId)
      .orderBy("startMs")
      .execute();
    stop.throwIfAborted();
    if (chunks.length === 0) return;
    const { durationMs, audioDeletedAt } = await db
      .selectFrom("meeting")
      .select(["durationMs", "audioDeletedAt"])
      .where("id", "=", meetingId)
      .executeTakeFirstOrThrow();
    if (audioDeletedAt != null) return;

    const outputPath = audioFiles.playbackPath(meetingId);
    const encoder = startEncoder(`${outputPath}.part`, stop);
    try {
      for (let startMs = 0; startMs < durationMs; startMs += WINDOW_MS) {
        stop.throwIfAborted();
        const endMs = Math.min(startMs + WINDOW_MS, durationMs);
        const window = createWindow(startMs, endMs);
        for (const chunk of chunks) {
          stop.throwIfAborted();
          if (chunk.startMs >= endMs) break;
          if (chunk.endMs <= startMs) continue;
          window.add(await audioFiles.readChunk(meetingId, chunk.takeId, chunk.seq), chunk.startMs);
        }
        await encoder.write(window.toPcm());
      }
      await encoder.finish();
    } catch (error) {
      // Otherwise FFmpeg would wait for the rest forever.
      failure.abort();
      throw error;
    }
    await rename(`${outputPath}.part`, outputPath);
    await db
      .updateTable("meeting")
      .set({ hasPlayback: 1 })
      .where("id", "=", meetingId)
      .where("audioDeletedAt", "is", null)
      .execute();
  };
}

/** FFmpeg turning PCM into AAC, which every browser plays and can seek in. */
function startEncoder(outputPath: string, signal: AbortSignal) {
  const { sampleRate } = settings.recording;
  const child = spawn(
    "ffmpeg",
    [
      ...["-v", "error", "-y"],
      ...["-f", "s16le", "-ar", String(sampleRate), "-ac", "1", "-i", "pipe:0"],
      // Evens out quiet and loud speakers.
      ...["-af", "dynaudnorm=framelen=400:gausssize=15:maxgain=8"],
      ...["-c:a", "aac", "-b:a", `${settings.playback.bitrateKbps}k`],
      // The index goes first, so playback starts before the whole file has loaded.
      ...["-movflags", "+faststart", "-f", "mp4", outputPath],
    ],
    { stdio: ["pipe", "ignore", "pipe"], signal },
  );
  let errors = "";
  child.stderr.setEncoding("utf8").on("data", (text: string) => (errors += text));
  const exited = new Promise<void>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg failed with code ${code ?? "none"}: ${errors}`));
    });
  });
  // Reported by `exited`; without a listener, the broken pipe would crash the process.
  child.stdin.on("error", () => undefined);
  exited.catch(() => undefined);

  return {
    async write(pcm: Int16Array) {
      if (child.stdin.write(new Uint8Array(pcm.buffer))) return;
      await Promise.race([once(child.stdin, "drain"), exited]);
    },
    async finish() {
      child.stdin.end();
      await exited;
    },
  };
}
