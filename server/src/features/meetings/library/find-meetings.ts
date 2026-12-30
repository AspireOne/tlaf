import { toSearchText } from "#/features/meetings/search-text.ts";

import { whereReadableBy } from "./meeting-readers.ts";
import { listMeetings, parseTopics } from "./meeting-store.ts";

import type { Database } from "#/shared/db/schema.ts";
import type { Kysely } from "kysely";

export type MeetingFilter = {
  /** All of these are in the title, the notes or the tasks. */
  words?: string | undefined;
  /** Part of the name of somebody who was there. */
  person?: string | undefined;
  since?: Temporal.Instant | undefined;
  before?: Temporal.Instant | undefined;
};

/** The meetings this person may read that match everything asked for, newest first. */
export async function findMeetings(
  db: Kysely<Database>,
  publicUrl: string,
  userId: number,
  { words = "", person = "", since, before }: MeetingFilter,
) {
  const meetings = await listMeetings(db, publicUrl, userId);
  const texts = words === "" ? null : await readSearchedTexts(db, userId);
  return meetings.filter(({ id, people, startedAt }) => {
    const began = Temporal.Instant.from(startedAt);
    if (since != null && Temporal.Instant.compare(began, since) < 0) return false;
    if (before != null && Temporal.Instant.compare(began, before) >= 0) return false;
    if (texts != null && !hasWords(texts.get(id) ?? "", words)) return false;
    return person === "" || people.some((name) => hasWords(name, person));
  });
}

/** The title and everything in the notes, by meeting. */
async function readSearchedTexts(db: Kysely<Database>, userId: number) {
  const meetings = await db
    .selectFrom("meeting")
    .select(["id", "title", "overview", "topics"])
    .where(whereReadableBy(userId))
    .execute();
  const tasks = await db
    .selectFrom("actionItem")
    .innerJoin("meeting", "meeting.id", "actionItem.meetingId")
    .select(["actionItem.meetingId", "actionItem.text"])
    .where(whereReadableBy(userId))
    .execute();
  const tasksOf = Map.groupBy(tasks, ({ meetingId }) => meetingId);
  return new Map(
    meetings.map(({ id, title, overview, topics }) => [
      id,
      [
        title ?? "",
        overview ?? "",
        ...parseTopics(topics).flatMap(({ heading, points }) => [
          heading,
          ...points.map(({ text }) => text),
        ]),
        ...(tasksOf.get(id) ?? []).map(({ text }) => text),
      ].join("\n"),
    ]),
  );
}

function hasWords(text: string, words: string): boolean {
  const searched = toSearchText(text);
  return toSearchText(words)
    .split(/\s+/u)
    .every((word) => searched.includes(word));
}
