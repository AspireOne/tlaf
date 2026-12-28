import { z } from "@hono/zod-openapi";
import { settings } from "@tlaf/settings";

import { createDailyLimit } from "#/features/meetings/daily-limit.ts";
import { enqueueJob } from "#/features/meetings/processing/job-queue.ts";
import { restartProcessing } from "#/features/meetings/processing/start-processing.ts";
import { readServerSettings } from "#/shared/db/server-settings.ts";
import { AppError } from "#/shared/http/errors.ts";

import type { Database } from "#/shared/db/schema.ts";
import type { Clock } from "#/shared/time.ts";
import type { MeetingRow } from "./meeting-store.ts";
import type { Kysely } from "kysely";

/** The step to do again. */
export const ReprocessSchema = z.discriminatedUnion("from", [
  z.object({ from: z.literal("summary") }),
  z.object({
    from: z.literal("transcript"),
    /** Without it, the one the server uses for new meetings. */
    transcriptionModel: z.enum(settings.transcription.models.map(({ id }) => id)).optional(),
  }),
]);

type Step = z.infer<typeof ReprocessSchema>;

/** Does the chosen step again, and the ones after it. Each owner can do so only so often. */
export function createReprocessing(db: Kysely<Database>, now: Clock) {
  const reserve = createDailyLimit(now, settings.jobs.maxRedosPerDay);
  return async (meeting: MeetingRow, step: Step): Promise<void> => {
    const slot = reserve(meeting.ownerId);
    if ("retryAt" in slot) {
      throw new AppError("redo_limit", "Too many notes and transcripts made again in a day");
    }
    try {
      await reprocessMeeting(db, now(), meeting, step);
    } catch (error) {
      slot.cancel();
      throw error;
    }
  };
}

async function reprocessMeeting(
  db: Kysely<Database>,
  now: Temporal.Instant,
  meeting: MeetingRow,
  step: Step,
): Promise<void> {
  if (meeting.status !== "ready" && meeting.status !== "failed") {
    throw new AppError("processing", "The meeting is still being processed");
  }
  if (step.from === "transcript" && meeting.audioDeletedAt != null) {
    throw new AppError("audio_deleted", "The audio was deleted");
  }
  await db.transaction().execute(async (trx) => {
    if (step.from === "transcript") {
      const model =
        step.transcriptionModel ?? (await readServerSettings(trx)).transcriptionModel.id;
      await restartProcessing(trx, now, meeting.id, model);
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
