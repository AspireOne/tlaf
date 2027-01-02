import { z } from "zod";

import { toBlocks } from "#/features/meetings/processing/transcript-blocks.ts";
import { TopicsSchema } from "#/features/meetings/topics.ts";
import { AppError } from "#/shared/http/errors.ts";

import { hasReaders, readersOf, whereReadableBy } from "./meeting-readers.ts";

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
      hasReaders(eb).as("hasReaders"),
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
  const peopleOf = await listPeople(db, whereReadableBy(userId));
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
  const openItemsOf = new Map(openItems.map((row) => [row.meetingId, row.count]));
  return meetings.map((meeting) => ({
    ...toMeeting(meeting),
    overview: meeting.overview,
    people: peopleOf.get(meeting.id) ?? [],
    topics: parseTopics(meeting.topics).map(({ heading }) => heading),
    ownerId: meeting.ownerId,
    ownerName: meeting.ownerName,
    share:
      meeting.ownerId === userId
        ? toShare(meeting, publicUrl, readers.get(meeting.id) ?? [])
        : null,
    openActionItems: openItemsOf.get(meeting.id) ?? 0,
  }));
}

/** Everybody Meet showed in the calls or who spoke in them, by meeting. */
async function listPeople(
  db: Kysely<Database>,
  whereMeeting: ReturnType<typeof whereReadableBy>,
): Promise<Map<string, string[]>> {
  const people = await db
    .selectFrom("participant")
    .innerJoin("meeting", "meeting.id", "participant.meetingId")
    .select(["participant.meetingId", "participant.name"])
    .where(whereMeeting)
    // The owner speaks under their account's name when Meet did not show who it was.
    .union(
      db
        .selectFrom("segment")
        .innerJoin("meeting", "meeting.id", "segment.meetingId")
        .select(["segment.meetingId", "segment.speaker as name"])
        .where(whereMeeting)
        .where("segment.speaker", "is not", null)
        .$narrowType<{ name: string }>(),
    )
    .orderBy("name")
    .execute();
  return new Map(
    [...Map.groupBy(people, ({ meetingId }) => meetingId)].map(([meetingId, rows]) => [
      meetingId,
      rows.map(({ name }) => name),
    ]),
  );
}

/** Everything the meeting page shows, for the owner and for visitors of a share link. */
export async function readMeetingContent(db: Kysely<Database>, meeting: MeetingRow) {
  const segments = isTranscribed(meeting)
    ? await db
        .selectFrom("segment")
        .select(["startMs", "endMs", "text", "speaker", "wordStartsMs"])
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
  const people = await listPeople(db, (eb) => eb.and([eb("meeting.id", "=", meeting.id)]));
  return {
    ...toMeeting(meeting),
    people: people.get(meeting.id) ?? [],
    summary:
      meeting.overview == null || meeting.topics == null
        ? null
        : {
            overview: meeting.overview,
            topics: parseTopics(meeting.topics),
            actionItems: actionItems.map((item) => ({ ...item, done: item.done === 1 })),
          },
    transcript: toBlocks(
      segments.map((segment) => ({
        ...segment,
        wordStartsMs: parseWordStarts(segment.wordStartsMs),
      })),
    ),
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
  const { ownerId } = meeting;
  if (ownerId !== userId) return { ownerId, ownerName, share: null };
  const readers = await readersOf(db, [meeting.id]);
  return { ownerId, ownerName, share: toShare(meeting, publicUrl, readers.get(meeting.id) ?? []) };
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

export const parseTopics = (stored: string | null) =>
  stored == null ? [] : TopicsSchema.parse(JSON.parse(stored));

const WordStartsSchema = z.array(z.int());
const parseWordStarts = (stored: string | null) =>
  stored == null ? null : WordStartsSchema.parse(JSON.parse(stored));

/** Until then the transcript is incomplete, and nobody in it has a name. */
const isTranscribed = ({ status, error }: MeetingRow) =>
  status === "summarizing" || status === "ready" || (status === "failed" && error === "summarize");

/** `isTranscribed` for a query. */
export const whereTranscribed = (eb: ExpressionBuilder<Database, "meeting">) =>
  eb.or([
    eb("meeting.status", "in", ["summarizing", "ready"]),
    eb("meeting.status", "=", "failed").and("meeting.error", "=", "summarize"),
  ]);

const toMeeting = ({ id, title, status, startedAt, durationMs, ...row }: MeetingRow) => ({
  id,
  title,
  status,
  startedAt,
  durationMs,
  hasAudio: row.hasPlayback === 1,
  audioDeleted: row.audioDeletedAt != null,
});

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
