import { randomBytes } from "node:crypto";

import { settings } from "@tlaf/settings";

import { hasReaders } from "#/features/meetings/library/meeting-readers.ts";
import { BYTES_PER_SAMPLE, samplesToMs } from "#/features/meetings/pcm.ts";
import { enqueueJob } from "#/features/meetings/processing/job-queue.ts";
import { finishMeeting } from "#/features/meetings/processing/start-processing.ts";
import { createToken } from "#/shared/auth/tokens.ts";
import { isUniqueViolation } from "#/shared/db/constraint-errors.ts";
import { readServerSettings } from "#/shared/db/server-settings.ts";
import { AppError } from "#/shared/http/errors.ts";
import { logger } from "#/shared/logger.ts";
import { formatInstant } from "#/shared/time.ts";

import type { AudioFiles } from "#/features/meetings/audio-files.ts";
import type { Database } from "#/shared/db/schema.ts";
import type { Kysely, Transaction } from "kysely";

const log = logger.child({ module: "recording" });

const { duringCallEverySeconds } = settings.transcription;
const { resumeWithinMinutes, minSeconds } = settings.recording;
const { maxHours, maxChannels, maxDevices, maxSpeakingSpans } = settings.recording;

/** No browser waits this long. It means that its clock was wrong and has been set since. */
const MAX_AGE_DAYS = 365;

type StartRequest = {
  /** Made by the browser, so that a start whose answer got lost can be sent again. It is random:
   * a count would start over after a database is restored from a backup, and audio still waiting in
   * a browser would end up in another meeting. */
  takeId: number;
  meetCode: string;
  title: string | null;
  /** Set when the recording began while the server could not be reached. */
  late: LateStart | null;
};

type LateStart = {
  /** How long ago it began. Not when, because the browser's clock may be wrong. Null when the clock
   * was changed since, so that nobody knows. */
  ageMs: number | null;
  /** Whether it has ended since. */
  isOver: boolean;
  /** Who was signed in when it began, if the browser knew. */
  userId: number | null;
};

/**
 * Starts recording a call. When its owner is recording it already, or was a moment ago (the Meet
 * tab was reloaded), the same meeting continues with another take. Not when others can see it
 * already: what is said next may not be meant for them, so it becomes a private meeting. Nor when
 * the meeting began too long ago.
 *
 * A late start is never refused because of a colleague's recording: the audio exists already, so
 * it becomes a meeting of its own.
 */
export async function startRecording(
  db: Kysely<Database>,
  now: Temporal.Instant,
  ownerId: number,
  request: StartRequest,
): Promise<{ meetingId: string }> {
  const { late } = request;
  try {
    return await db.transaction().execute((trx) => insertTake(trx, now, ownerId, request));
  } catch (error) {
    // One recording per call at a time; the database watches over it.
    if (!isUniqueViolation(error)) throw error;
    if (late?.isOver === false) {
      return await startRecording(db, now, ownerId, {
        ...request,
        late: { ...late, isOver: true },
      });
    }
    throw new AppError("already_recording", "Somebody else is already recording this call");
  }
}

async function insertTake(
  trx: Transaction<Database>,
  now: Temporal.Instant,
  ownerId: number,
  { takeId, meetCode, title, late }: StartRequest,
): Promise<{ meetingId: string }> {
  const ageMs = late == null ? 0 : late.ageMs;
  const isAgeKnown = ageMs != null && ageMs <= MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
  const startedAt = now.subtract({ milliseconds: isAgeKnown ? ageMs : 0 });

  const known = await trx
    .selectFrom("take")
    .innerJoin("meeting", "meeting.id", "take.meetingId")
    .select(["meeting.id", "meeting.ownerId", "meeting.startedAt", "take.offsetMs"])
    .where("take.id", "=", takeId)
    .executeTakeFirst();
  if (known != null) {
    if (known.ownerId !== ownerId) throw new AppError("forbidden", "Somebody else's recording");
    // A server that hung took the first request up late, and the take seemed to begin only then.
    // Nothing of the take is here yet: the browser sends it once it knows that the start arrived.
    const offsetMs = Math.round(startedAt.since(known.startedAt).total("milliseconds"));
    if (offsetMs < 0) {
      await trx
        .updateTable("meeting")
        .set({ startedAt: formatInstant(startedAt) })
        .where("id", "=", known.id)
        .where("durationMs", "=", 0)
        .execute();
    } else if (offsetMs < known.offsetMs) {
      await trx.updateTable("take").set({ offsetMs }).where("id", "=", takeId).execute();
    }
    return { meetingId: known.id };
  }
  // Only now: whoever a known take belongs to is certain, whatever the browser remembered.
  if (late?.userId != null && late.userId !== ownerId) {
    throw new AppError("forbidden", "Somebody else's recording");
  }

  // A recording that is over does not keep others from recording the call. Its meeting is like one
  // whose browser disappeared and now sends the rest.
  const isRecording = late?.isOver !== true;
  const previous = await trx
    .selectFrom("meeting")
    .select((eb) => [
      ...(["id", "startedAt", "durationMs", "status"] as const),
      eb.or([eb("shareAccess", "!=", "none"), hasReaders(eb)]).as("isShared"),
    ])
    .where("meetCode", "=", meetCode)
    .where("ownerId", "=", ownerId)
    .where("startedAt", "<=", formatInstant(startedAt))
    // Audio added to a meeting whose audio has expired would be refused.
    .where("audioDeletedAt", "is", null)
    .orderBy("startedAt", "desc")
    .executeTakeFirst();
  // Without its age, a recording could end up in the middle of another call.
  if (previous != null && isAgeKnown) {
    const offsetMs = startedAt.since(previous.startedAt).total("milliseconds");
    const isSameCall =
      (isRecording && previous.status === "recording") ||
      offsetMs <= previous.durationMs + resumeWithinMinutes * 60_000;
    const canGoOn = !previous.isShared && offsetMs <= maxHours * 60 * 60 * 1000;
    if (isSameCall && !canGoOn) {
      // Its last audio may still be on the way, which is added like any other late audio.
      if (isRecording) await finishMeeting(trx, now, previous.id);
    } else if (isSameCall) {
      await trx
        .updateTable("meeting")
        .set({
          lastContactAt: formatInstant(now),
          ...(isRecording && { status: "recording", error: null }),
        })
        .where("id", "=", previous.id)
        .execute();
      await trx
        .insertInto("take")
        .values({ id: takeId, meetingId: previous.id, offsetMs: Math.round(offsetMs) })
        .execute();
      return { meetingId: previous.id };
    }
  }

  const meetingId = randomBytes(9).toString("base64url");
  const { transcriptionModel } = await readServerSettings(trx);
  await trx
    .insertInto("meeting")
    .values({
      id: meetingId,
      ownerId,
      meetCode,
      title,
      status: isRecording ? "recording" : "ready",
      startedAt: formatInstant(startedAt),
      lastContactAt: formatInstant(now),
      shareToken: createToken(),
      transcriptionModel: transcriptionModel.id,
    })
    .execute();
  await trx.insertInto("take").values({ id: takeId, meetingId, offsetMs: 0 }).execute();
  return { meetingId };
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

  const isKept = await db.transaction().execute(async (trx) => {
    if (!(await hasRoomFor(trx, meetingId, channel))) return false;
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
    return true;
  });
  if (isKept) return;
  // Not refused, for the same reason as in `withinLimits`.
  log.warn({ meetingId, takeId, channel }, "Audio of a channel beyond the limit ignored");
  await audioFiles.deleteChunk(meetingId, takeId, seq);
}

/** Whether the meeting has this channel already, or can get another one. */
async function hasRoomFor(
  trx: Transaction<Database>,
  meetingId: string,
  channel: string,
): Promise<boolean> {
  const ofMeeting = trx.selectFrom("audioChunk").where("meetingId", "=", meetingId);
  const known = await ofMeeting
    .select("channel")
    .where("channel", "=", channel)
    .limit(1)
    .executeTakeFirst();
  if (known != null) return true;
  const channels = await ofMeeting.select("channel").distinct().execute();
  return channels.length < maxChannels;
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
  activity: Activity,
): Promise<void> {
  const { meetingId, offsetMs } = await requireTake(db, ownerId, takeId);
  await db.transaction().execute(async (trx) => {
    const { participants, speaking } = await withinLimits(trx, meetingId, activity);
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
    await keepAlive(trx, now, meetingId, offsetMs + activity.untilMs);
  });
}

/**
 * Leaves out what is beyond the limits of a meeting. It is not refused, because the extension would
 * then hold back the rest of the recording.
 */
async function withinLimits(
  trx: Transaction<Database>,
  meetingId: string,
  { participants, speaking }: Activity,
): Promise<Pick<Activity, "participants" | "speaking">> {
  if (participants.length === 0 && speaking.length === 0) return { participants, speaking };
  const known = await trx
    .selectFrom("participant")
    .select("deviceId")
    .where("meetingId", "=", meetingId)
    .union(trx.selectFrom("speakingSpan").select("deviceId").where("meetingId", "=", meetingId))
    .execute();
  const { spanCount } = await trx
    .selectFrom("speakingSpan")
    .select((eb) => eb.fn.countAll<number>().as("spanCount"))
    .where("meetingId", "=", meetingId)
    .executeTakeFirstOrThrow();

  const devices = new Set(known.map(({ deviceId }) => deviceId));
  const isAllowed = (deviceId: string) => {
    if (devices.size < maxDevices) devices.add(deviceId);
    return devices.has(deviceId);
  };
  const kept = {
    participants: participants.filter(({ deviceId }) => isAllowed(deviceId)),
    speaking: speaking
      .filter(({ deviceId }) => isAllowed(deviceId))
      .slice(0, Math.max(0, maxSpeakingSpans - spanCount)),
  };
  const ignored = {
    participants: participants.length - kept.participants.length,
    speaking: speaking.length - kept.speaking.length,
  };
  if (ignored.participants > 0 || ignored.speaking > 0) {
    log.warn({ meetingId, ignored }, "Activity beyond the limits of a meeting ignored");
  }
  return kept;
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
      .where("durationMs", "<", minSeconds * 1000)
      .executeTakeFirst();
    if (numDeletedRows > 0) return { discarded: true };
    await finishMeeting(trx, now, meetingId);
    return { discarded: false };
  });
}
