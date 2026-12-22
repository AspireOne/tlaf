import { settings } from "@tlaf/settings";

import { formatInstant } from "#/shared/time.ts";

import type { Database, JobKind } from "#/shared/db/schema.ts";
import type { Kysely, Transaction } from "kysely";

type Db = Kysely<Database> | Transaction<Database>;

export type Job = { id: number; meetingId: string; kind: JobKind; attempts: number };

/**
 * Queues work on a meeting. At most one job of a kind waits per meeting: queuing it again only
 * ever moves it earlier.
 */
export async function enqueueJob(
  db: Db,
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
 * Schedules another attempt, or gives up. Returns whether it gave up. Does nothing when the job is
 * gone: its meeting was deleted.
 */
export async function failJob(
  db: Kysely<Database>,
  job: Job,
  now: Temporal.Instant,
): Promise<{ gaveUp: boolean }> {
  const attempts = job.attempts + 1;
  const gaveUp = attempts >= settings.jobs.maxAttempts;
  await db.transaction().execute(async (trx) => {
    const failed = await trx
      .deleteFrom("job")
      .where("id", "=", job.id)
      .returning("id")
      .executeTakeFirst();
    if (failed == null || gaveUp) return;
    const waitSeconds = settings.jobs.retryAfterSeconds * 2 ** job.attempts;
    await enqueueJob(trx, job.meetingId, job.kind, now.add({ seconds: waitSeconds }));
    await trx
      .updateTable("job")
      .set({ attempts })
      .where("meetingId", "=", job.meetingId)
      .where("kind", "=", job.kind)
      .where("state", "=", "queued")
      .execute();
  });
  return { gaveUp };
}

/** Jobs that were running when the server stopped start over. */
export async function requeueInterruptedJobs(db: Kysely<Database>): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const interrupted = await trx
      .deleteFrom("job")
      .where("state", "=", "running")
      .returning(["meetingId", "kind", "runAfter"])
      .execute();
    for (const { meetingId, kind, runAfter } of interrupted) {
      await enqueueJob(trx, meetingId, kind, Temporal.Instant.from(runAfter));
    }
  });
}
