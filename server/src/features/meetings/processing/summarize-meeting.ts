import { settings } from "@tlaf/settings";

import { createDailyLimit } from "#/features/meetings/daily-limit.ts";
import { type Topics } from "#/features/meetings/topics.ts";
import { readServerSettings } from "#/shared/db/server-settings.ts";

import { ServiceUnavailableError } from "./service-unavailable.ts";
import {
  lineOf,
  summaryInput,
  summaryInstructions,
  SummaryReplySchema,
  type SummaryReply,
} from "./summary-prompt.ts";

import type { Database } from "#/shared/db/schema.ts";
import type { Clock } from "#/shared/time.ts";
import type { LlmClient } from "./llm-client.ts";
import type { Kysely } from "kysely";

export function createSummarizeHandler(db: Kysely<Database>, llm: LlmClient, now: Clock) {
  const reserve = createDailyLimit(now, settings.jobs.maxNotesPerDay);
  return async (meetingId: string, signal: AbortSignal) => {
    const meeting = await db
      .selectFrom("meeting")
      .innerJoin("user", "user.id", "meeting.ownerId")
      .select(["meeting.title", "meeting.startedAt", "meeting.status", "meeting.ownerId"])
      .select(["user.glossary", "user.noteInstructions"])
      .where("meeting.id", "=", meetingId)
      .executeTakeFirst();
    if (meeting?.status !== "summarizing") return;
    const segments = await db
      .selectFrom("segment")
      .select(["startMs", "endMs", "text", "speaker"])
      .where("meetingId", "=", meetingId)
      .orderBy("startMs")
      .execute();

    const { notesModel } = await readServerSettings(db);
    // Even an unusable answer can cost credit.
    const slot = reserve(meeting.ownerId);
    if ("retryAt" in slot) return slot;
    let answer: unknown;
    try {
      answer = await llm.completeJson(
        notesModel,
        summaryInstructions(meeting),
        summaryInput(meeting, segments),
        signal,
      );
    } catch (error) {
      if (error instanceof ServiceUnavailableError) slot.cancel();
      throw error;
    }
    const reply = SummaryReplySchema.parse(answer);
    await saveSummary(db, meetingId, reply, segments);
    return undefined;
  };
}

async function saveSummary(
  db: Kysely<Database>,
  meetingId: string,
  reply: SummaryReply,
  segments: readonly { startMs: number }[],
): Promise<void> {
  const timeOf = (ref: number) => lineOf(segments, ref).startMs;
  const topics: Topics = reply.topics.map(({ heading, points }) => ({
    heading,
    points: points.map(({ text, ref }) => ({ text, atMs: timeOf(ref) })),
  }));
  const actionItems = reply.actionItems.map(({ text, assignee, ref }) => ({
    meetingId,
    text,
    assignee,
    atMs: timeOf(ref),
  }));

  await db.transaction().execute(async (trx) => {
    const meeting = await trx
      .selectFrom("meeting")
      .select("status")
      .where("id", "=", meetingId)
      .executeTakeFirst();
    const next = await trx
      .selectFrom("job")
      .select("id")
      .where("meetingId", "=", meetingId)
      .where("kind", "=", "summarize")
      .where("state", "=", "queued")
      .executeTakeFirst();
    // Deleted, or more audio arrived meanwhile and a new summary follows.
    if (meeting?.status !== "summarizing" || next != null) return;
    await trx.deleteFrom("actionItem").where("meetingId", "=", meetingId).execute();
    if (actionItems.length > 0) await trx.insertInto("actionItem").values(actionItems).execute();
    await trx
      .updateTable("meeting")
      .set((eb) => ({
        title: eb.fn.coalesce("title", eb.val(reply.title)),
        overview: reply.overview,
        topics: JSON.stringify(topics),
        status: "ready",
      }))
      .where("id", "=", meetingId)
      .execute();
  });
}
