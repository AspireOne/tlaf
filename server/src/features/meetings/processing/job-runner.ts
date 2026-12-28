import { setTimeout as sleep } from "node:timers/promises";

import { JOB_KINDS, type JobKind } from "#/shared/db/schema.ts";
import { logger } from "#/shared/logger.ts";

import {
  claimJob,
  completeJob,
  failJob,
  findInterruptedJobs,
  releaseJob,
  type Job,
} from "./job-queue.ts";

import type { Database } from "#/shared/db/schema.ts";
import type { Clock } from "#/shared/time.ts";
import type { Kysely } from "kysely";

const log = logger.child({ module: "job-runner" });

const IDLE_POLL_MS = 500;

type Deferred = { retryAt: Temporal.Instant };

type JobHandlers = Record<
  JobKind,
  (meetingId: string, signal: AbortSignal) => Promise<void> | Promise<Deferred | undefined>
>;

type Options = {
  db: Kysely<Database>;
  handlers: JobHandlers;
  /** How many jobs of each kind run at once. */
  concurrency: Record<JobKind, number>;
  now: Clock;
};

/** Works the job queue until stopped. Every kind has workers of its own, so none waits for another. */
export async function startJobRunner({ db, handlers, concurrency, now }: Options) {
  async function fail(job: Job, error: unknown): Promise<void> {
    const { kind, meetingId, attempts } = job;
    const { gaveUp } = await failJob(db, job, error, now());
    log.error({ err: error, kind, meetingId, attempts, gaveUp }, "Job failed");
  }

  // Counted as an attempt: a job that kills the server would otherwise do so at every start.
  for (const job of await findInterruptedJobs(db)) {
    await fail(job, new Error("The server died during the job"));
  }

  const stopping = new AbortController();
  const { signal } = stopping;

  async function run(job: Job): Promise<void> {
    const { kind, meetingId } = job;
    const startedAt = performance.now();
    try {
      const deferred = await handlers[kind](meetingId, signal);
      if (deferred != null) {
        await releaseJob(db, job, deferred.retryAt);
        log.info({ kind, meetingId, retryAt: deferred.retryAt }, "Job deferred");
        return;
      }
      await completeJob(db, job);
      log.info({ kind, meetingId, ms: Math.round(performance.now() - startedAt) }, "Job done");
    } catch (error) {
      if (signal.aborted) await releaseJob(db, job, now());
      else await fail(job, error);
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
