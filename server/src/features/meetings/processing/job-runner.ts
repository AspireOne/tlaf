import { setTimeout as sleep } from "node:timers/promises";

import { JOB_KINDS, type JobKind } from "#/shared/db/schema.ts";
import { logger } from "#/shared/logger.ts";

import { claimJob, completeJob, failJob, requeueInterruptedJobs, type Job } from "./job-queue.ts";

import type { Database } from "#/shared/db/schema.ts";
import type { Clock } from "#/shared/time.ts";
import type { Kysely } from "kysely";

const log = logger.child({ module: "job-runner" });

const IDLE_POLL_MS = 500;

type JobHandlers = Record<JobKind, (meetingId: string, signal: AbortSignal) => Promise<void>>;

type Options = {
  db: Kysely<Database>;
  handlers: JobHandlers;
  /** How many jobs of each kind run at once. */
  concurrency: Record<JobKind, number>;
  now: Clock;
};

/** Works the job queue until stopped. Every kind has workers of its own, so none waits for another. */
export async function startJobRunner({ db, handlers, concurrency, now }: Options) {
  await requeueInterruptedJobs(db);
  const stopping = new AbortController();
  const { signal } = stopping;

  async function run(job: Job): Promise<void> {
    const { kind, meetingId } = job;
    const startedAt = performance.now();
    try {
      await handlers[kind](meetingId, signal);
      await completeJob(db, job);
      log.info({ kind, meetingId, ms: Math.round(performance.now() - startedAt) }, "Job done");
    } catch (error) {
      // The next start requeues it.
      if (signal.aborted) return;
      const { gaveUp } = await failJob(db, job, now());
      log.error({ err: error, kind, meetingId, attempt: job.attempts + 1, gaveUp }, "Job failed");
      // A missing mix only costs playback. While recording, new audio queues the job again.
      if (gaveUp && kind !== "mix") {
        await db
          .updateTable("meeting")
          .set({ status: "failed", error: kind })
          .where("id", "=", meetingId)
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
    }
  }

  async function work(kind: JobKind): Promise<void> {
    while (!signal.aborted) {
      const job = await claimJob(db, kind, now());
      if (job == null) await sleep(IDLE_POLL_MS, undefined, { signal }).catch(() => undefined);
      else await run(job);
    }
  }

  const workers = JOB_KINDS.flatMap((kind) =>
    Array.from({ length: concurrency[kind] }, () => work(kind)),
  );
  // A worker only throws when the database fails, and nothing works without it.
  for (const worker of workers) {
    worker.catch((error: unknown) => {
      log.fatal({ err: error }, "Job worker crashed");
      process.exit(1);
    });
  }

  return {
    async stop() {
      stopping.abort();
      await Promise.all(workers);
    },
  };
}
