import { settings } from "@tlaf/settings";

import { formatInstant } from "#/shared/time.ts";

import { ServiceUnavailableError } from "./service-unavailable.ts";

import type { Database, JobKind } from "#/shared/db/schema.ts";
import type { Kysely, Transaction } from "kysely";

export type Job = { id: number; meetingId: string; kind: JobKind; attempts: number };

/**
 * Queues work on a meeting. At most one job of a kind waits per meeting: queuing it again only
 * ever moves it earlier.
 */
export async function enqueueJob(
  db: Kysely<Database>,
  meetingId: string,
  kind: JobKind,
  runAfter: Temporal.Instant,
): Promise<void> {
  await db
    .insertInto("job")
    .values({ meetingId, kind, state: "queued", runAfter: formatInstant(runAfter) })
    .onConflict((conflict) =>
      conflict.columns(["meetingId", "kind", "state"]).doUpdateSet((eb) => ({
        runAfter: eb.fn<string>("min", ["job.runAfter", "excluded.runAfter"]),
      })),
    )
    .execute();
}

/** Takes the job that has waited longest, or null. One meeting never runs a kind twice at once. */
export async function claimJob(
  db: Kysely<Database>,
  kind: JobKind,
  now: Temporal.Instant,
): Promise<Job | null> {
  const job = await db
    .updateTable("job")
    .set({ state: "running" })
    .where("id", "=", (eb) =>
      eb
        .selectFrom("job as next")
        .select("next.id")
        .where("next.kind", "=", kind)
        .where("next.state", "=", "queued")
        .where("next.runAfter", "<=", formatInstant(now))
        .where("next.meetingId", "not in", (inner) =>
          inner
            .selectFrom("job as busy")
            .select("busy.meetingId")
            .where("busy.kind", "=", kind)
            .where("busy.state", "=", "running"),
        )
        .orderBy("next.runAfter")
        .orderBy("next.id")
        .limit(1),
    )
    .returning(["id", "meetingId", "kind", "attempts"])
    .executeTakeFirst();
  return job ?? null;
}

export async function completeJob(db: Kysely<Database>, job: Job): Promise<void> {
  await db.deleteFrom("job").where("id", "=", job.id).execute();
}

/**
 * Schedules another attempt, or gives up and marks the meeting as failed. Returns whether it gave
 * up. An unavailable service never makes it give up. Does nothing when the job is gone: its
 * meeting was deleted.
 */
export async function failJob(
  db: Kysely<Database>,
  job: Job,
  error: unknown,
  now: Temporal.Instant,
): Promise<{ gaveUp: boolean }> {
  const { maxAttempts, retryAfterSeconds, unavailableRetrySeconds } = settings.jobs;
  const isUnavailable = error instanceof ServiceUnavailableError;
  const attempts = isUnavailable ? job.attempts : job.attempts + 1;
  const gaveUp = attempts >= maxAttempts;
  await db.transaction().execute(async (trx) => {
    if (!(await deleteJob(trx, job))) return;
    if (gaveUp) {
      await failMeeting(trx, job);
      return;
    }
    const waitSeconds = isUnavailable
      ? unavailableRetrySeconds
      : retryAfterSeconds * 2 ** job.attempts;
    await requeueJob(trx, { ...job, attempts }, now.add({ seconds: waitSeconds }), isUnavailable);
  });
  return { gaveUp };
}

/** Hands a job back that a stopping server did not finish. That uses up no attempt. */
export async function releaseJob(
  db: Kysely<Database>,
  job: Job,
  now: Temporal.Instant,
): Promise<void> {
  await db.transaction().execute(async (trx) => {
    if (await deleteJob(trx, job)) await requeueJob(trx, job, now, false);
  });
}

/** Whether it was still there. */
async function deleteJob(trx: Transaction<Database>, { id }: Job): Promise<boolean> {
  const { numDeletedRows } = await trx.deleteFrom("job").where("id", "=", id).executeTakeFirst();
  return numDeletedRows > 0;
}

async function requeueJob(
  trx: Transaction<Database>,
  { meetingId, kind, attempts }: Job,
  runAfter: Temporal.Instant,
  isUnavailable: boolean,
): Promise<void> {
  await enqueueJob(trx, meetingId, kind, runAfter);
  await trx
    .updateTable("job")
    .set({ attempts, unavailable: isUnavailable ? 1 : 0 })
    .where("meetingId", "=", meetingId)
    .where("kind", "=", kind)
    .where("state", "=", "queued")
    .execute();
}

async function failMeeting(trx: Transaction<Database>, { meetingId, kind }: Job): Promise<void> {
  // A missing mix only costs playback.
  if (kind === "mix") return;
  await trx
    .updateTable("meeting")
    .set({ status: "failed", error: kind })
    .where("id", "=", meetingId)
    // While recording, new audio queues the job again.
    .where("status", "=", kind === "summarize" ? "summarizing" : "transcribing")
    // More audio arrived meanwhile, and the same work waits to be done again.
    .where("id", "not in", (eb) =>
      eb
        .selectFrom("job")
        .select("job.meetingId")
        .where("job.kind", "=", kind)
        .where("job.state", "=", "queued"),
    )
    .execute();
}

/**
 * Jobs that were running when the server died. Only before the workers start. A server that stops
 * in order releases its jobs, so one of these may be what killed it.
 */
export const findInterruptedJobs = (db: Kysely<Database>): Promise<Job[]> =>
  db
    .selectFrom("job")
    .select(["id", "meetingId", "kind", "attempts"])
    .where("state", "=", "running")
    .execute();
