import { serveStatic } from "@hono/node-server/serve-static";

import { AppError } from "#/shared/http/errors.ts";

import type { AudioFiles } from "#/features/meetings/audio-files.ts";
import type { MeetingRow } from "./meeting-store.ts";
import type { Context, Env } from "hono";

/** Sends the mixed recording. Answers range requests, which seeking needs. */
export async function servePlayback(
  c: Context<Env, string>,
  audioFiles: AudioFiles,
  meeting: MeetingRow,
) {
  if (meeting.audioDeletedAt != null) throw new AppError("audio_deleted", "The audio was deleted");
  const missing = () => new AppError("not_found", "The recording is not ready");
  if (meeting.hasPlayback !== 1) throw missing();
  // The same address answers differently once access or the recording changes.
  c.header("Cache-Control", "private, no-cache");
  const path = audioFiles.playbackPath(meeting.id);
  const response = await serveStatic({ root: "/", path })(c, () => Promise.resolve());
  if (!(response instanceof Response)) throw missing();
  // Hono does not know the file type, and Safari plays nothing without it.
  response.headers.set("Content-Type", "audio/mp4");
  return response;
}
