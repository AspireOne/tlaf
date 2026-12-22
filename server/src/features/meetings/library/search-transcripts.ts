import { toSearchText } from "#/features/meetings/search-text.ts";

import { whereTranscribed } from "./meeting-store.ts";

import type { Database } from "#/shared/db/schema.ts";
import type { Kysely } from "kysely";

const MAX_QUOTES = 50;

/** What was said in this person's meetings with all of these words, newest meetings first. */
export async function searchTranscripts(db: Kysely<Database>, ownerId: number, search: string) {
  let query = db
    .selectFrom("segment")
    .innerJoin("meeting", "meeting.id", "segment.meetingId")
    .select(["meeting.id as meetingId", "meeting.title", "meeting.startedAt"])
    .select(["segment.startMs", "segment.speaker", "segment.text"])
    .where("meeting.ownerId", "=", ownerId)
    .where(whereTranscribed);
  for (const word of toSearchText(search).split(/\s+/u)) {
    query = query.where((eb) => eb(eb.fn("instr", ["segment.searchText", eb.val(word)]), ">", 0));
  }
  return query
    .orderBy("meeting.startedAt", "desc")
    .orderBy("segment.startMs")
    .limit(MAX_QUOTES)
    .execute();
}
