import { randomInt } from "node:crypto";

import { settings } from "@tlaf/settings";
import { expect, test } from "vitest";

import { createTestApp, type TestApp } from "#/test/test-app.ts";

import { claimJob, completeJob, enqueueJob, failJob } from "./job-queue.ts";
import { startJobRunner } from "./job-runner.ts";
import { ServiceUnavailableError } from "./service-unavailable.ts";

/** A database with two meetings to queue jobs for. */
async function arrange() {
  const test = await createTestApp();
  const owner = await test.signUp("Anna");
  const start = async (meetCode: string) => {
    const body = { takeId: randomInt(1, 2 ** 48 - 1), meetCode, title: null, late: null };
    return (await owner.ok<{ meetingId: string }>("POST", "/recordings", body)).meetingId;
  };
  return { ...test, first: await start("aaa-aaaa-aaa"), second: await start("bbb-bbbb-bbb") };
}

test("meetings take turns, and one meeting never runs the same work twice at once", async () => {
  const { db, now, first, second } = await arrange();
  await enqueueJob(db, first, "transcribe", now());
  await enqueueJob(db, second, "transcribe", now());

  const running = await claimJob(db, "transcribe", now());
  await enqueueJob(db, first, "transcribe", now());

  expect(running?.meetingId).toBe(first);
  expect((await claimJob(db, "transcribe", now()))?.meetingId).toBe(second);
  expect(await claimJob(db, "transcribe", now())).toBeNull();
  if (running != null) await completeJob(db, running);
  expect((await claimJob(db, "transcribe", now()))?.meetingId).toBe(first);
});

test("queuing again only ever moves a job earlier", async () => {
  const { db, now, first } = await arrange();
  await enqueueJob(db, first, "transcribe", now().add({ seconds: 60 }));
  await enqueueJob(db, first, "transcribe", now());
  await enqueueJob(db, first, "transcribe", now().add({ seconds: 60 }));

  expect(await claimJob(db, "transcribe", now())).not.toBeNull();
  expect(await claimJob(db, "transcribe", now().add({ hours: 1 }))).toBeNull();
});

test("a failing job waits longer each time and is given up in the end", async () => {
  const { db, now, advance, first } = await arrange();
  const { maxAttempts, retryAfterSeconds } = settings.jobs;
  await db.updateTable("meeting").set({ status: "summarizing" }).execute();
  await enqueueJob(db, first, "summarize", now());

  const outcomes: boolean[] = [];
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const job = await claimJob(db, "summarize", now());
    if (job == null) throw new Error(`No job on attempt ${attempt}`);
    outcomes.push((await failJob(db, job, new Error("Wrong reply"), now())).gaveUp);
    expect(await claimJob(db, "summarize", now())).toBeNull();
    advance({ seconds: retryAfterSeconds * 2 ** attempt });
  }

  expect(outcomes).toEqual([...Array.from({ length: maxAttempts - 1 }, () => false), true]);
  expect(await claimJob(db, "summarize", now())).toBeNull();
  const statusOf = db.selectFrom("meeting").select("status").where("id", "=", first);
  expect(await statusOf.executeTakeFirst()).toEqual({ status: "failed" });
});

test("a job waits for an unavailable service without using up its attempts", async () => {
  const { db, now, advance, first } = await arrange();
  await db.updateTable("meeting").set({ status: "summarizing" }).execute();
  await enqueueJob(db, first, "summarize", now());

  for (let hour = 0; hour < 3 * settings.jobs.maxAttempts; hour++) {
    const job = await claimJob(db, "summarize", now());
    if (job == null) throw new Error("The job is gone");
    await failJob(db, job, new ServiceUnavailableError("Out of credit"), now());
    expect(await claimJob(db, "summarize", now())).toBeNull();
    advance({ hours: 1 });
  }

  expect(await claimJob(db, "summarize", now())).toMatchObject({ meetingId: first, attempts: 0 });
});

test("giving up does not fail a meeting whose work waits to be done again", async () => {
  const { db, now, first } = await arrange();
  await db.updateTable("meeting").set({ status: "summarizing" }).execute();
  await enqueueJob(db, first, "summarize", now());
  const job = await claimJob(db, "summarize", now());
  if (job == null) throw new Error("The job is there");
  await enqueueJob(db, first, "summarize", now());

  await failJob(
    db,
    { ...job, attempts: settings.jobs.maxAttempts - 1 },
    new Error("Wrong reply"),
    now(),
  );

  const statusOf = db.selectFrom("meeting").select("status").where("id", "=", first);
  expect(await statusOf.executeTakeFirst()).toEqual({ status: "summarizing" });
  expect((await claimJob(db, "summarize", now()))?.meetingId).toBe(first);
});

/** Starts the server's workers. They stop in order, as for an update. */
async function startWorkers({ db, now }: Pick<TestApp, "db" | "now">, work: () => Promise<void>) {
  return await startJobRunner({
    db,
    now,
    handlers: { transcribe: work, mix: work, summarize: work },
    concurrency: { transcribe: 1, mix: 1, summarize: 1 },
  });
}

test("a job that kills the server every time is given up in the end", async () => {
  const app = await arrange();
  const { db, now, advance, first } = app;
  await db.updateTable("meeting").set({ status: "summarizing" }).execute();
  await enqueueJob(db, first, "summarize", now());

  for (let attempt = 0; attempt < settings.jobs.maxAttempts; attempt++) {
    expect(await claimJob(db, "summarize", now())).toMatchObject({ attempts: attempt });
    // The server dies here. The next one starts.
    const runner = await startWorkers(app, () => Promise.resolve());
    await runner.stop();
    advance({ hours: 1 });
  }

  expect(await claimJob(db, "summarize", now())).toBeNull();
  const statusOf = db.selectFrom("meeting").select(["status", "error"]).where("id", "=", first);
  expect(await statusOf.executeTakeFirst()).toEqual({ status: "failed", error: "summarize" });
});

test("a job stopped by an update of the server starts over without using up an attempt", async () => {
  const app = await arrange();
  const { db, now, first } = app;
  await enqueueJob(db, first, "mix", now());
  await db.updateTable("job").set({ attempts: 2 }).execute();
  const begun = Promise.withResolvers<null>();
  const work = Promise.withResolvers<never>();

  const runner = await startWorkers(app, () => {
    begun.resolve(null);
    return work.promise;
  });
  await begun.promise;
  const stopped = runner.stop();
  work.reject(new Error("Aborted"));
  await stopped;

  expect(await claimJob(db, "mix", now())).toMatchObject({ meetingId: first, attempts: 2 });
});
