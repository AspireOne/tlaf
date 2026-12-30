import { toSearchText } from "#/features/meetings/search-text.ts";

import { listMeetings } from "./meeting-store.ts";

import type { Database } from "#/shared/db/schema.ts";
import type { Kysely } from "kysely";

export type MeetingFilter = {
  /** All of these are in the title or the notes. */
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
  return meetings.filter(({ title, overview, topics, people, startedAt }) => {
    const began = Temporal.Instant.from(startedAt);
    if (since != null && Temporal.Instant.compare(began, since) < 0) return false;
    if (before != null && Temporal.Instant.compare(began, before) >= 0) return false;
    return (
      hasWords([title ?? "", overview ?? "", ...topics].join(" "), words) &&
      (person === "" || people.some((name) => hasWords(name, person)))
    );
  });
}

function hasWords(text: string, words: string): boolean {
  const searched = toSearchText(text);
  return toSearchText(words)
    .split(/\s+/u)
    .every((word) => searched.includes(word));
}
