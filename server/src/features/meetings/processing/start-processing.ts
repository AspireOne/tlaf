import { enqueueJob } from "./job-queue.ts";

import type { Database } from "#/shared/db/schema.ts";
import type { Transaction } from "kysely";

/**
 * Moves a recorded meeting on to processing. Does nothing when that already happened, unless
 * audio arrived since (the recorder was offline for longer than we waited): then transcription
 * goes on with the new audio.
 */
export async function finishMeeting(
  trx: Transaction<Database>,
  now: Temporal.Instant,
  meetingId: string,
): Promise<void> {
  const { status } = await trx
    .selectFrom("meeting")
    .select("status")
    .where("id", "=", meetingId)
    .executeTakeFirstOrThrow();
  if (status !== "recording" && !(await hasUntranscribedAudio(trx, meetingId))) return;
  await startProcessing(trx, now, meetingId);
}

export async function hasUntranscribedAudio(
  trx: Transaction<Database>,
  meetingId: string,
): Promise<boolean> {
  const row = await trx
    .selectFrom("audioChunk as chunk")
    .leftJoin("channelProgress as progress", (join) =>
      join
        .onRef("progress.meetingId", "=", "chunk.meetingId")
        .onRef("progress.channel", "=", "chunk.channel"),
    )
    .select("chunk.seq")
    .where("chunk.meetingId", "=", meetingId)
    .where("chunk.endMs", ">", (eb) => eb.fn.coalesce("progress.transcribedUntilMs", eb.val(0)))
    .limit(1)
    .executeTakeFirst();
  return row != null;
}

/** Transcribes and summarizes a finished meeting from the start, with this model. Its title stays. */
export async function restartProcessing(
  trx: Transaction<Database>,
  now: Temporal.Instant,
  meetingId: string,
  transcriptionModel: string,
): Promise<void> {
  await trx
    .updateTable("meeting")
    .set({ transcriptionModel })
    .where("id", "=", meetingId)
    .execute();
  await trx.deleteFrom("segment").where("meetingId", "=", meetingId).execute();
  await trx.deleteFrom("channelProgress").where("meetingId", "=", meetingId).execute();
  await startProcessing(trx, now, meetingId);
}

async function startProcessing(
  trx: Transaction<Database>,
  now: Temporal.Instant,
  meetingId: string,
): Promise<void> {
  await trx
    .updateTable("meeting")
    .set({ status: "transcribing", error: null })
    .where("id", "=", meetingId)
    .execute();
  await enqueueJob(trx, meetingId, "transcribe", now);
  await enqueueJob(trx, meetingId, "mix", now);
}
