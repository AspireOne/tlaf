import { settings } from "@tlaf/settings";

import { createWindow } from "#/features/meetings/pcm.ts";
import { toSearchText } from "#/features/meetings/search-text.ts";
import { findTranscriptionModel, type TranscriptionModel } from "#/shared/db/server-settings.ts";
import { logger } from "#/shared/logger.ts";

import { attributeSpeakers, MIC_CHANNEL } from "./attribute-speakers.ts";
import { enqueueJob } from "./job-queue.ts";
import { nextSlice, type Slice } from "./next-slice.ts";
import { hasUntranscribedAudio } from "./start-processing.ts";

import type { AudioFiles } from "#/features/meetings/audio-files.ts";
import type { AudioChunkTable, Database } from "#/shared/db/schema.ts";
import type { Clock } from "#/shared/time.ts";
import type { SttClient } from "./stt-client.ts";
import type { Kysely } from "kysely";

const { channelsPerTurn } = settings.transcription;
const log = logger.child({ module: "transcribe" });

export type TranscribeDependencies = {
  db: Kysely<Database>;
  audioFiles: AudioFiles;
  stt: SttClient;
  now: Clock;
};

/**
 * Transcribes one slice of up to `channelsPerTurn` channels, then queues itself again, so
 * meetings recorded at the same time take turns. When a finished meeting has nothing left, it
 * names the speakers and hands over to the summary.
 */
export function createTranscribeHandler({ db, audioFiles, stt, now }: TranscribeDependencies) {
  return async (meetingId: string, signal: AbortSignal): Promise<void> => {
    const meeting = await db
      .selectFrom("meeting")
      .select(["status", "durationMs", "transcriptionModel"])
      .where("id", "=", meetingId)
      .executeTakeFirst();
    if (meeting?.status !== "recording" && meeting?.status !== "transcribing") return;

    const model = findTranscriptionModel(meeting.transcriptionModel);
    const heardUntilMs = meeting.status === "recording" ? meeting.durationMs : null;
    const chunks = await db
      .selectFrom("audioChunk")
      .selectAll()
      .where("meetingId", "=", meetingId)
      .orderBy("startMs")
      .execute();
    const progress = new Map(
      (
        await db
          .selectFrom("channelProgress")
          .select(["channel", "transcribedUntilMs"])
          .where("meetingId", "=", meetingId)
          .execute()
      ).map((row) => [row.channel, row.transcribedUntilMs]),
    );

    const ready = [];
    for (const [channel, channelChunks] of Map.groupBy(chunks, (chunk) => chunk.channel)) {
      const slice = nextSlice(channelChunks, progress.get(channel) ?? 0, heardUntilMs);
      if (slice == null) continue;
      // An unfinished sentence waits for the audio that completes it.
      ready.push({ channel, slice, isUnfinished: !slice.isFinal && !slice.isCut });
    }
    // Unfinished speech comes last: it may take a place in every turn without getting any further.
    ready.sort(
      (a, b) =>
        Number(a.isUnfinished) - Number(b.isUnfinished) || a.slice.startMs - b.slice.startMs,
    );
    for (const { channel, slice } of ready.slice(0, channelsPerTurn)) {
      const consumedMs = await transcribeSlice(model, meetingId, channel, slice, signal);
      if (slice.isCut && consumedMs <= 0) throw new Error("The speech worker made no progress");
    }

    if (ready.some(({ isUnfinished }) => !isUnfinished))
      await enqueueJob(db, meetingId, "transcribe", now());
    else if (meeting.status === "transcribing") await finishTranscript(db, meetingId, now());
  };

  async function transcribeSlice(
    model: TranscriptionModel,
    meetingId: string,
    channel: string,
    slice: Slice<AudioChunkTable>,
    signal: AbortSignal,
  ): Promise<number> {
    const window = createWindow(slice.startMs, slice.endMs);
    for (const { takeId, seq, startMs } of slice.chunks) {
      window.add(await audioFiles.readChunk(meetingId, takeId, seq), startMs);
    }
    const { isFinal } = slice;
    const { segments, consumedMs } = await stt.transcribe(model, window.toPcm(), {
      isFinal,
      signal,
    });
    // A finished slice is done as a whole, whatever rounding the worker did.
    const untilMs = isFinal ? slice.endMs : slice.startMs + consumedMs;

    await db.transaction().execute(async (trx) => {
      if (segments.length > 0) {
        await trx
          .insertInto("segment")
          .values(
            segments.map((segment) => ({
              meetingId,
              channel,
              startMs: slice.startMs + segment.startMs,
              endMs: slice.startMs + segment.endMs,
              text: segment.text,
              wordStartsMs:
                segment.wordStartsMs &&
                JSON.stringify(segment.wordStartsMs.map((ms) => slice.startMs + ms)),
              searchText: toSearchText(segment.text),
            })),
          )
          .execute();
      }
      await trx
        .insertInto("channelProgress")
        .values({ meetingId, channel, transcribedUntilMs: untilMs })
        .onConflict((conflict) =>
          conflict.columns(["meetingId", "channel"]).doUpdateSet({ transcribedUntilMs: untilMs }),
        )
        .execute();
    });
    log.info(
      {
        ...{ meetingId, channel, model: model.id, startMs: slice.startMs, untilMs },
        segments: segments.length,
      },
      "Slice transcribed",
    );
    return untilMs - slice.startMs;
  }
}

async function finishTranscript(
  db: Kysely<Database>,
  meetingId: string,
  now: Temporal.Instant,
): Promise<void> {
  const segments = await db
    .selectFrom("segment")
    .select(["id", "channel", "startMs", "endMs"])
    .where("meetingId", "=", meetingId)
    .execute();
  const spans = await db
    .selectFrom("speakingSpan")
    .select(["deviceId", "startMs", "endMs"])
    .where("meetingId", "=", meetingId)
    .execute();
  const participants = await db
    .selectFrom("participant")
    .select(["deviceId", "name"])
    .where("meetingId", "=", meetingId)
    .execute();
  const names = new Map(participants.map(({ deviceId, name }) => [deviceId, name]));
  const { ownerName } = await db
    .selectFrom("meeting")
    .innerJoin("user", "user.id", "meeting.ownerId")
    .select("user.name as ownerName")
    .where("meeting.id", "=", meetingId)
    .executeTakeFirstOrThrow();
  const speakers = attributeSpeakers(segments, spans);
  const unnamed = segments.filter((s) => s.channel !== MIC_CHANNEL && !speakers.has(s.id)).length;

  const isFinished = await db.transaction().execute(async (trx) => {
    const meeting = await trx
      .selectFrom("meeting")
      .select("status")
      .where("id", "=", meetingId)
      .executeTakeFirst();
    // The recorder came back meanwhile, or the meeting was deleted.
    if (meeting?.status !== "transcribing") return false;
    if (await hasUntranscribedAudio(trx, meetingId)) {
      await enqueueJob(trx, meetingId, "transcribe", now);
      return false;
    }
    for (const { id, channel } of segments) {
      const deviceName = names.get(speakers.get(id) ?? "");
      const speaker = deviceName ?? (channel === MIC_CHANNEL ? ownerName : null);
      await trx.updateTable("segment").set({ speaker }).where("id", "=", id).execute();
    }
    const isEmpty = segments.length === 0;
    await trx
      .updateTable("meeting")
      // Notes of an earlier transcript do not belong to an empty one.
      .set(isEmpty ? { status: "ready", overview: null, topics: null } : { status: "summarizing" })
      .where("id", "=", meetingId)
      .execute();
    if (isEmpty) await trx.deleteFrom("actionItem").where("meetingId", "=", meetingId).execute();
    else await enqueueJob(trx, meetingId, "summarize", now);
    return true;
  });
  if (!isFinished) return;
  log.info({ meetingId, segments: segments.length, unnamed }, "Transcript finished");
}
