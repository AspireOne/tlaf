import { enqueueJob } from "#/features/meetings/processing/job-queue.ts";
import { toBlocks } from "#/features/meetings/processing/transcript-blocks.ts";
import { restartProcessing } from "#/features/meetings/recording/recording-store.ts";
import { TopicsSchema } from "#/features/meetings/topics.ts";
import { readServerSettings } from "#/shared/db/server-settings.ts";
import { AppError } from "#/shared/http/errors.ts";

import { readersOf, whereReadableBy } from "./meeting-readers.ts";

import type { Database, MeetingTable } from "#/shared/db/schema.ts";
import type { ExpressionBuilder, Kysely, Selectable } from "kysely";

export type MeetingRow = Selectable<MeetingTable>;

/** Account IDs start at 1. */
const NOBODY = 0;

export async function requireOwnMeeting(
  db: Kysely<Database>,
  ownerId: number,
  meetingId: string,
): Promise<MeetingRow> {
  const meeting = await db
    .selectFrom("meeting")
    .selectAll()
    .where("id", "=", meetingId)
    .where("ownerId", "=", ownerId)
    .executeTakeFirst();
  if (meeting == null) throw new AppError("not_found", "No such meeting");
  return meeting;
}

/** A meeting of one's own, or one that its owner added this person to. */
export async function requireReadableMeeting(
  db: Kysely<Database>,
  userId: number,
  meetingId: string,
): Promise<MeetingRow> {
  const meeting = await db
    .selectFrom("meeting")
    .selectAll()
    .where("id", "=", meetingId)
    .where(whereReadableBy(userId))
    .executeTakeFirst();
  if (meeting == null) throw new AppError("not_found", "No such meeting");
  return meeting;
}

/** The meeting behind a share link, as far as its access setting lets this visitor in. */
export async function requireSharedMeeting(
  db: Kysely<Database>,
  shareToken: string,
  visitorId: number | null,
): Promise<MeetingRow> {
  const meeting = await db
    .selectFrom("meeting")
    .selectAll()
    .select((eb) => [
      whereReadableBy(visitorId ?? NOBODY)(eb).as("isReadable"),
      eb
        .exists(
          eb
            .selectFrom("meetingReader")
            .select("meetingReader.userId")
            .whereRef("meetingReader.meetingId", "=", "meeting.id"),
        )
        .as("hasReaders"),
    ])
    .where("shareToken", "=", shareToken)
    .executeTakeFirst();
  // The link always works for the owner and the people they added. For others it does not exist.
  if (meeting?.isReadable) return meeting;
  if (meeting?.shareAccess === "anyone") return meeting;
  // Signed in, this visitor may turn out to be one of the people who can read it.
  if (visitorId == null && (meeting?.shareAccess === "members" || meeting?.hasReaders)) {
    throw new AppError("signed_out", "Sign in to see this meeting");
  }
  if (meeting == null || meeting.shareAccess === "none") {
    throw new AppError("not_found", "This meeting is not shared");
  }
  return meeting;
}

/** One's own meetings and those one was added to. */
export async function listMeetings(db: Kysely<Database>, publicUrl: string, userId: number) {
  const meetings = await db
    .selectFrom("meeting")
    .innerJoin("user as owner", "owner.id", "meeting.ownerId")
    .selectAll("meeting")
    .select("owner.name as ownerName")
    .where(whereReadableBy(userId))
    .orderBy("startedAt", "desc")
    .execute();
  const people = await db
    .selectFrom("participant")
    .innerJoin("meeting", "meeting.id", "participant.meetingId")
    .select(["participant.meetingId", "participant.name"])
    .where(whereReadableBy(userId))
    // The owner speaks under their account's name when Meet did not show who it was.
    .union(
      db
        .selectFrom("segment")
        .innerJoin("meeting", "meeting.id", "segment.meetingId")
        .select(["segment.meetingId", "segment.speaker as name"])
        .where(whereReadableBy(userId))
        .where("segment.speaker", "is not", null)
        .$narrowType<{ name: string }>(),
    )
    .orderBy("name")
    .execute();
  const openItems = await db
    .selectFrom("actionItem")
    .innerJoin("meeting", "meeting.id", "actionItem.meetingId")
    .select((eb) => ["actionItem.meetingId", eb.fn.countAll<number>().as("count")])
    .where(whereReadableBy(userId))
    .where("actionItem.done", "=", 0)
    .groupBy("actionItem.meetingId")
    .execute();
  const readers = await readersOf(
    db,
    meetings.filter(({ ownerId }) => ownerId === userId).map(({ id }) => id),
  );
  const { audioDays } = await readServerSettings(db);
  const peopleOf = Map.groupBy(people, (row) => row.meetingId);
  const openItemsOf = new Map(openItems.map((row) => [row.meetingId, row.count]));
  return meetings.map((meeting) => ({
    ...toMeeting(meeting, audioDays),
    overview: meeting.overview,
    people: (peopleOf.get(meeting.id) ?? []).map((row) => row.name),
    topics: parseTopics(meeting.topics).map(({ heading }) => heading),
    ownerName: meeting.ownerName,
    share:
      meeting.ownerId === userId
        ? toShare(meeting, publicUrl, readers.get(meeting.id) ?? [])
        : null,
    openActionItems: openItemsOf.get(meeting.id) ?? 0,
  }));
}

/** Everything the meeting page shows, for the owner and for visitors of a share link. */
export async function readMeetingContent(db: Kysely<Database>, meeting: MeetingRow) {
  const segments = isTranscribed(meeting)
    ? await db
        .selectFrom("segment")
        .select(["startMs", "endMs", "text", "speaker"])
        .where("meetingId", "=", meeting.id)
        .orderBy("startMs")
        .orderBy("id")
        .execute()
    : [];
  // Read together: the mix may finish at any moment.
  const { hasPlayback, audioPending, isWaiting } = await db
    .selectFrom("meeting")
    .select((eb) => [
      "hasPlayback",
      eb
        .exists(
          eb
            .selectFrom("job")
            .select("job.id")
            .whereRef("job.meetingId", "=", "meeting.id")
            .where("job.kind", "=", "mix"),
        )
        .as("audioPending"),
      eb
        .exists(
          eb
            .selectFrom("job")
            .select("job.id")
            .whereRef("job.meetingId", "=", "meeting.id")
            .where("job.unavailable", "=", 1),
        )
        .as("isWaiting"),
    ])
    .where("meeting.id", "=", meeting.id)
    .executeTakeFirstOrThrow();
  const actionItems = await db
    .selectFrom("actionItem")
    .select(["id", "text", "assignee", "atMs", "done"])
    .where("meetingId", "=", meeting.id)
    .orderBy("id")
    .execute();
  const { audioDays } = await readServerSettings(db);
  return {
    ...toMeeting(meeting, audioDays),
    summary:
      meeting.overview == null || meeting.topics == null
        ? null
        : {
            overview: meeting.overview,
            topics: parseTopics(meeting.topics),
            actionItems: actionItems.map((item) => ({ ...item, done: item.done === 1 })),
          },
    transcript: toBlocks(segments),
    transcribedMs: await transcribedMs(db, meeting),
    hasAudio: hasPlayback === 1,
    audioPending: Boolean(audioPending),
    waitsForService: Boolean(isWaiting),
  };
}

/** Whose meeting it is, and to them who else may read it. Nobody else learns that. */
export async function readSharing(
  db: Kysely<Database>,
  meeting: MeetingRow,
  publicUrl: string,
  userId: number,
) {
  const { name: ownerName } = await db
    .selectFrom("user")
    .select("name")
    .where("id", "=", meeting.ownerId)
    .executeTakeFirstOrThrow();
  if (meeting.ownerId !== userId) return { ownerName, share: null };
  const readers = await readersOf(db, [meeting.id]);
  return { ownerName, share: toShare(meeting, publicUrl, readers.get(meeting.id) ?? []) };
}

const toShare = (
  { shareAccess, shareToken }: MeetingRow,
  publicUrl: string,
  readers: readonly { id: number; name: string; email: string; pictureUrl: string | null }[],
) => ({
  access: shareAccess,
  url: `${publicUrl}/s/${shareToken}`,
  readers: readers.map(({ id, name, email, pictureUrl }) => ({ id, name, email, pictureUrl })),
});

const parseTopics = (stored: string | null) =>
  stored == null ? [] : TopicsSchema.parse(JSON.parse(stored));

/** Until then the transcript is incomplete, and nobody in it has a name. */
const isTranscribed = ({ status, error }: MeetingRow) =>
  status === "summarizing" || status === "ready" || (status === "failed" && error === "summarize");

/** `isTranscribed` for a query. */
export const whereTranscribed = (eb: ExpressionBuilder<Database, "meeting">) =>
  eb.or([
    eb("meeting.status", "in", ["summarizing", "ready"]),
    eb("meeting.status", "=", "failed").and("meeting.error", "=", "summarize"),
  ]);

function toMeeting(
  { id, title, status, startedAt, durationMs, ...row }: MeetingRow,
  audioDays: number,
) {
  return {
    ...{ id, title, status, startedAt, durationMs },
    hasAudio: row.hasPlayback === 1,
    audioDeleted: row.audioDeletedAt != null,
    audioExpiresAt:
      row.audioDeletedAt == null
        ? Temporal.Instant.from(row.lastContactAt)
            .add({ hours: audioDays * 24 })
            .toString()
        : null,
  };
}

/** How far the slowest channel has got, for the progress bar. */
async function transcribedMs(db: Kysely<Database>, meeting: MeetingRow): Promise<number> {
  if (meeting.status !== "transcribing" && meeting.status !== "recording")
    return meeting.durationMs;
  const { audio, done } = await db
    .selectFrom("audioChunk as chunk")
    .leftJoin("channelProgress as progress", (join) =>
      join
        .onRef("progress.meetingId", "=", "chunk.meetingId")
        .onRef("progress.channel", "=", "chunk.channel"),
    )
    .select((eb) => [
      eb.fn
        .coalesce(eb.fn.sum<number>(eb("chunk.endMs", "-", eb.ref("chunk.startMs"))), eb.lit(0))
        .as("audio"),
      eb.fn
        .coalesce(
          eb.fn
            .sum<number>(eb("chunk.endMs", "-", eb.ref("chunk.startMs")))
            .filterWhere("progress.transcribedUntilMs", ">=", eb.ref("chunk.endMs")),
          eb.lit(0),
        )
        .as("done"),
    ])
    .where("chunk.meetingId", "=", meeting.id)
    .executeTakeFirstOrThrow();
  return audio === 0 ? 0 : Math.round((meeting.durationMs * done) / audio);
}

/** Does the chosen step again, and the ones after it. */
export async function reprocessMeeting(
  db: Kysely<Database>,
  now: Temporal.Instant,
  meeting: MeetingRow,
  from: "transcript" | "summary",
): Promise<void> {
  if (meeting.status !== "ready" && meeting.status !== "failed") {
    throw new AppError("processing", "The meeting is still being processed");
  }
  if (from === "transcript" && meeting.audioDeletedAt != null) {
    throw new AppError("audio_deleted", "The audio was deleted");
  }
  await db.transaction().execute(async (trx) => {
    if (from === "transcript") {
      await restartProcessing(trx, now, meeting.id);
      return;
    }
    await trx
      .updateTable("meeting")
      .set({ status: "summarizing", error: null })
      .where("id", "=", meeting.id)
      .execute();
    await enqueueJob(trx, meeting.id, "summarize", now);
  });
}
