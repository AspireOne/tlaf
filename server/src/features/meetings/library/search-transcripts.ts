import { z } from "@hono/zod-openapi";

import { toSearchText } from "#/features/meetings/search-text.ts";
import { formatInstant } from "#/shared/time.ts";

import { whereReadableBy, whereSharedBetween } from "./meeting-readers.ts";
import { whereTranscribed } from "./meeting-store.ts";

import type { Database } from "#/shared/db/schema.ts";
import type { Kysely } from "kysely";

const MAX_QUOTES = 50;

export const TranscriptSearchSchema = z.object({
  words: z.string().trim().min(1).max(200),
  /** Only in meetings that the one who searches and this person share with each other. */
  person: z.coerce.number().int().positive().optional(),
});

/** What was said in the meetings this person may read with all of these words, newest meetings first. */
export async function searchTranscripts(
  db: Kysely<Database>,
  userId: number,
  {
    words,
    person,
    since,
    before,
  }: z.infer<typeof TranscriptSearchSchema> & {
    since?: Temporal.Instant | undefined;
    before?: Temporal.Instant | undefined;
  },
) {
  let query = db
    .selectFrom("segment")
    .innerJoin("meeting", "meeting.id", "segment.meetingId")
    .select(["meeting.id as meetingId", "meeting.title", "meeting.startedAt"])
    .innerJoin("user as owner", "owner.id", "meeting.ownerId")
    .select((eb) =>
      eb
        .case()
        .when("owner.id", "=", userId)
        .then(null)
        .else(eb.ref("owner.name"))
        .end()
        .as("sharedBy"),
    )
    .select(["segment.startMs", "segment.speaker", "segment.text"])
    .where(whereReadableBy(userId))
    .where(whereTranscribed);
  if (person != null) query = query.where(whereSharedBetween(userId, person));
  if (since != null) query = query.where("meeting.startedAt", ">=", formatInstant(since));
  if (before != null) query = query.where("meeting.startedAt", "<", formatInstant(before));
  for (const word of toSearchText(words).split(/\s+/u)) {
    query = query.where((eb) => eb(eb.fn("instr", ["segment.searchText", eb.val(word)]), ">", 0));
  }
  const quotes = await query
    .orderBy("meeting.startedAt", "desc")
    .orderBy("segment.startMs")
    .limit(MAX_QUOTES + 1)
    .execute();
  return { quotes: quotes.slice(0, MAX_QUOTES), hasMore: quotes.length > MAX_QUOTES };
}
