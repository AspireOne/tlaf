import { AppError } from "#/shared/http/errors.ts";

import type { Database } from "#/shared/db/schema.ts";
import type { Kysely } from "kysely";

const MAX_LISTED = 200;

/** The tasks from all of a person's meetings, newest meetings first. */
export async function listActionItems(db: Kysely<Database>, ownerId: number, done: boolean) {
  const rows = await db
    .selectFrom("actionItem")
    .innerJoin("meeting", "meeting.id", "actionItem.meetingId")
    .select(["actionItem.id", "actionItem.text", "actionItem.assignee", "actionItem.atMs"])
    .select(["actionItem.done", "actionItem.meetingId"])
    .select(["meeting.title as meetingTitle", "meeting.startedAt as meetingStartedAt"])
    .where("meeting.ownerId", "=", ownerId)
    .where("actionItem.done", "=", done ? 1 : 0)
    .orderBy("meeting.startedAt", "desc")
    .orderBy("actionItem.id")
    .limit(MAX_LISTED + 1)
    .execute();
  return {
    items: rows.slice(0, MAX_LISTED).map((row) => ({ ...row, done: row.done === 1 })),
    hasMore: rows.length > MAX_LISTED,
  };
}

export async function setActionItem(
  db: Kysely<Database>,
  meetingId: string,
  actionItemId: number,
  done: boolean,
): Promise<void> {
  const updated = await db
    .updateTable("actionItem")
    .set({ done: done ? 1 : 0 })
    .where("id", "=", actionItemId)
    .where("meetingId", "=", meetingId)
    .returning("id")
    .executeTakeFirst();
  if (updated == null) throw new AppError("not_found", "No such action item");
}

/** Removes a task that is none: the model that writes the notes can be wrong. */
export async function deleteActionItem(
  db: Kysely<Database>,
  meetingId: string,
  actionItemId: number,
): Promise<void> {
  await db
    .deleteFrom("actionItem")
    .where("id", "=", actionItemId)
    .where("meetingId", "=", meetingId)
    .execute();
}
