import { randomBytes, randomInt } from "node:crypto";

import { settings } from "@tlaf/settings";

import { BYTES_PER_SAMPLE, samplesToMs } from "#/features/meetings/pcm.ts";
import { enqueueJob } from "#/features/meetings/processing/job-queue.ts";
import { createToken } from "#/shared/auth/tokens.ts";
import { isConstraintError } from "#/shared/db/constraint-errors.ts";
import { AppError } from "#/shared/http/errors.ts";
import { formatInstant } from "#/shared/time.ts";

import type { AudioFiles } from "#/features/meetings/audio-files.ts";
import type { Database } from "#/shared/db/schema.ts";
import type { Kysely, Transaction } from "kysely";

const { duringCallEverySeconds } = settings.transcription;
const { resumeWithinMinutes, minSeconds } = settings.recording;

/** The most `randomInt` can do, and safe as a JavaScript number. */
const MAX_TAKE_ID = 2 ** 48 - 1;

export type Take = { meetingId: string; takeId: number };

/**
 * Starts recording a call. When its owner is recording it already, or was a moment ago (the Meet
 * tab was reloaded), the same meeting continues with another take.
 */
export async function startRecording(
  db: Kysely<Database>,
  now: Temporal.Instant,
  ownerId: number,
  { meetCode, title }: { meetCode: string; title: string | null },
): Promise<Take> {
  try {
    return await db.transaction().execute(async (trx) => {
      const endedAfter = formatInstant(now.subtract({ minutes: resumeWithinMinutes }));
      const current = await trx
        .selectFrom("meeting")
        .select(["id", "startedAt"])
        .where("meetCode", "=", meetCode)
        .where("ownerId", "=", ownerId)
        .where((eb) =>
          eb.or([eb("status", "=", "recording"), eb("lastContactAt", ">=", endedAfter)]),
        )
        .orderBy("startedAt", "desc")
        .executeTakeFirst();
      if (current != null) {
        await trx
          .updateTable("meeting")
          .set({ status: "recording", error: null, lastContactAt: formatInstant(now) })
          .where("id", "=", current.id)
          .execute();
        const elapsedMs = now.since(Temporal.Instant.from(current.startedAt)).total("milliseconds");
        return { meetingId: current.id, takeId: await insertTake(trx, current.id, elapsedMs) };
      }
      const meetingId = randomBytes(9).toString("base64url");
      await trx
        .insertInto("meeting")
        .values({
          id: meetingId,
          ownerId,
          meetCode,
          title,
          status: "recording",
          startedAt: formatInstant(now),
          lastContactAt: formatInstant(now),
          shareToken: createToken(),
        })
        .execute();
      return { meetingId, takeId: await insertTake(trx, meetingId, 0) };
    });
  } catch (error) {
    // One recording per call at a time; the database watches over it.
    if (isConstraintError(error, "unique")) {
      throw new AppError("already_recording", "Somebody else is already recording this call");
    }
    throw error;
  }
}

/**
 * A take's number is random, so it is never used twice, and says nothing about order. A count would start over after a database
 * is restored from a backup, and audio still waiting in a browser would end up in another meeting.
 */
async function insertTake(
  trx: Transaction<Database>,
  meetingId: string,
  offsetMs: number,
): Promise<number> {
  const id = randomInt(1, MAX_TAKE_ID);
  await trx
    .insertInto("take")
    .values({ id, meetingId, offsetMs: Math.round(offsetMs) })
    .execute();
  return id;
}

/** The take of a recording this person owns, whose audio still exists. */
async function requireTake(db: Kysely<Database>, ownerId: number, takeId: number) {
  const take = await db
    .selectFrom("take")
    .innerJoin("meeting", "meeting.id", "take.meetingId")
    .select([
      "take.id",
      "take.meetingId",
      "take.offsetMs",
      "meeting.ownerId",
      "meeting.audioDeletedAt",
    ])
    .where("take.id", "=", takeId)
    .executeTakeFirst();
  if (take == null) throw new AppError("not_found", "No such recording");
  // Told apart from a deleted recording: the extension keeps the audio until its owner is back.
  if (take.ownerId !== ownerId) throw new AppError("forbidden", "Somebody else's recording");
  if (take.audioDeletedAt != null) throw new AppError("audio_deleted", "The audio was deleted");
  return take;
}

/** Stores a piece of audio. Sending the same piece again changes nothing. */
export async function addAudio(
  db: Kysely<Database>,
  audioFiles: AudioFiles,
  now: Temporal.Instant,
  ownerId: number,
  chunk: { takeId: number; seq: number; channel: string; startMs: number; pcm: Uint8Array },
): Promise<void> {
  const { takeId, seq, channel, pcm } = chunk;
  if (pcm.length === 0 || pcm.length % BYTES_PER_SAMPLE !== 0) {
    throw new AppError("invalid_request", "The audio must be 16-bit samples");
  }
  const { meetingId, offsetMs } = await requireTake(db, ownerId, takeId);
  await audioFiles.writeChunk(meetingId, takeId, seq, pcm);
  const startMs = offsetMs + chunk.startMs;
  const endMs = startMs + samplesToMs(pcm.length / BYTES_PER_SAMPLE);

  await db.transaction().execute(async (trx) => {
    await trx
      .insertInto("audioChunk")
      .values({ takeId, seq, meetingId, channel, startMs, endMs })
      .onConflict((conflict) => conflict.doNothing())
      .execute();
    await keepAlive(trx, now, meetingId, endMs);
    const { status } = await trx
      .selectFrom("meeting")
      .select("status")
      .where("id", "=", meetingId)
      .executeTakeFirstOrThrow();
    if (status === "recording") {
      await enqueueJob(trx, meetingId, "transcribe", now.add({ seconds: duringCallEverySeconds }));
    } else {
      // Late audio belongs in the recording people play too. A little later, so that one mix is
      // enough for all of it.
      await enqueueJob(trx, meetingId, "mix", now.add({ seconds: duringCallEverySeconds }));
    }
  });
}

export type Activity = {
  /** How far into the take the recorder has listened. */
  untilMs: number;
  participants: { deviceId: string; name: string }[];
  speaking: { deviceId: string; startMs: number; endMs: number }[];
};

/** Stores who Meet showed as speaking. Also the recorder's sign of life during silence. */
export async function addActivity(
  db: Kysely<Database>,
  now: Temporal.Instant,
  ownerId: number,
  takeId: number,
  { untilMs, participants, speaking }: Activity,
): Promise<void> {
  const { meetingId, offsetMs } = await requireTake(db, ownerId, takeId);
  await db.transaction().execute(async (trx) => {
    if (participants.length > 0) {
      await trx
        .insertInto("participant")
        .values(participants.map((participant) => ({ meetingId, ...participant })))
        .onConflict((conflict) =>
          conflict
            .columns(["meetingId", "deviceId"])
            .doUpdateSet((eb) => ({ name: eb.ref("excluded.name") })),
        )
        .execute();
    }
    if (speaking.length > 0) {
      await trx
        .insertInto("speakingSpan")
        .values(
          speaking.map(({ deviceId, startMs, endMs }) => ({
            meetingId,
            deviceId,
            startMs: offsetMs + startMs,
            endMs: offsetMs + endMs,
          })),
        )
        .onConflict((conflict) =>
          conflict
            .columns(["meetingId", "deviceId", "startMs"])
            .doUpdateSet((eb) => ({ endMs: eb.ref("excluded.endMs") })),
        )
        .execute();
    }
    await keepAlive(trx, now, meetingId, offsetMs + untilMs);
  });
}

async function keepAlive(
  trx: Transaction<Database>,
  now: Temporal.Instant,
  meetingId: string,
  untilMs: number,
): Promise<void> {
  await trx
    .updateTable("meeting")
    .set((eb) => ({
      lastContactAt: formatInstant(now),
      durationMs: eb.fn<number>("max", ["durationMs", eb.val(untilMs)]),
    }))
    .where("id", "=", meetingId)
    .execute();
}

/**
 * Ends the recording a take belongs to, unless a newer take goes on: after an offline spell, the
 * end of the old one can arrive when the call is already being recorded again.
 *
 * A meeting that turns out too short is deleted. Only here, where the recorder says that this was
 * all: one that merely fell silent may still hold the rest.
 */
export async function finishRecording(
  db: Kysely<Database>,
  now: Temporal.Instant,
  ownerId: number,
  takeId: number,
): Promise<{ discarded: boolean }> {
  const { meetingId, offsetMs } = await requireTake(db, ownerId, takeId);
  return await db.transaction().execute(async (trx) => {
    const newer = await trx
      .selectFrom("take")
      .select("id")
      .where("meetingId", "=", meetingId)
      .where("offsetMs", ">", offsetMs)
      .executeTakeFirst();
    if (newer != null) return { discarded: false };
    const { numDeletedRows } = await trx
      .deleteFrom("meeting")
      .where("id", "=", meetingId)
      .where("status", "=", "recording")
      .where("durationMs", "<", minSeconds * 1000)
      .executeTakeFirst();
    if (numDeletedRows > 0) return { discarded: true };
    await finishMeeting(trx, now, meetingId);
    return { discarded: false };
  });
}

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

/** Transcribes and summarizes a finished meeting from the start. Its title stays. */
export async function restartProcessing(
  trx: Transaction<Database>,
  now: Temporal.Instant,
  meetingId: string,
): Promise<void> {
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
