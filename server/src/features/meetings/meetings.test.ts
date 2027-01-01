import { randomInt } from "node:crypto";

import { settings } from "@tlaf/settings";
import { sql } from "kysely";
import { expect, test, vi } from "vitest";

import { readServerSettings } from "#/shared/db/server-settings.ts";
import { formatInstant } from "#/shared/time.ts";
import { createTestApp, tokenOf, type TestApp, type TestClient } from "#/test/test-app.ts";

import { claimJob, completeJob, enqueueJob } from "./processing/job-queue.ts";
import { startJobRunner } from "./processing/job-runner.ts";
import { createMixHandler } from "./processing/mix-meeting.ts";
import { ServiceUnavailableError } from "./processing/service-unavailable.ts";
import { createSummarizeHandler } from "./processing/summarize-meeting.ts";
import { createTranscribeHandler } from "./processing/transcribe-meeting.ts";
import { sweep } from "./sweeper.ts";

import type { LlmClient } from "./processing/llm-client.ts";
import type { SttClient } from "./processing/stt-client.ts";

const MEET_CODE = "abc-defg-hij";
const CHUNK_MS = 5000;
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

type Take = { meetingId: string; takeId: number };
type Span = { deviceId: string; startMs: number; endMs: number };
type Meeting = {
  title: string | null;
  status: string;
  durationMs: number;
  hasAudio: boolean;
  audioDeleted: boolean;
  transcript: { speaker: string | null; text: string; startMs: number }[];
  summary: { overview: string; actionItems: { id: number; atMs: number; done: boolean }[] } | null;
  share: { access: string; url: string };
};

type Late = { ageMs: number | null; isOver: boolean; userId: number | null };

/** What a browser sends. Each start has a number of its own. */
const createStart = (late: Late | null = null, meetCode = MEET_CODE) => ({
  ...{ takeId: randomInt(1, 2 ** 48 - 1), meetCode, title: null, late },
});

async function sendStart(client: TestClient, start: ReturnType<typeof createStart>): Promise<Take> {
  const { meetingId } = await client.ok<{ meetingId: string }>("POST", "/recordings", start);
  return { meetingId, takeId: start.takeId };
}

const startRecording = (client: TestClient, meetCode = MEET_CODE) =>
  sendStart(client, createStart(null, meetCode));

/** Begun this long ago, while the server was down. */
const startLate = (client: TestClient, ageMs: number | null, late: Partial<Late> = {}) =>
  sendStart(client, createStart({ ageMs, isOver: true, userId: null, ...late }));

/** Says first that it listened for long enough to be kept. */
async function finishRecording(client: TestClient, { takeId }: Take): Promise<void> {
  const untilMs = settings.recording.minSeconds * 1000;
  await client.ok("POST", `/takes/${takeId}/activity`, { untilMs, participants: [], speaking: [] });
  await client.ok("POST", `/takes/${takeId}/finish`);
}

/** Five seconds of a tone, loud enough to survive encoding. */
const tone = () =>
  new Uint8Array(
    Int16Array.from({ length: CHUNK_MS * 16 }, (_, i) => Math.sin(i / 6) * 8000).buffer,
  );

const uploadPath = (
  { takeId }: Pick<Take, "takeId">,
  seq: number,
  startMs = seq * CHUNK_MS,
  channel = "mic",
) => `/takes/${takeId}/audio/${seq}?channel=${channel}&startMs=${startMs}`;

/** Hears one sentence in every piece of audio it gets. */
const stt: SttClient = {
  transcribe: (_model, pcm) =>
    Promise.resolve({
      segments: [{ startMs: 0, endMs: pcm.length / 16, text: "Pošlu to v pátek." }],
      consumedMs: pcm.length / 16,
    }),
};

const REPLY = {
  title: "Páteční zásilka",
  overview: "Domluvili jsme se na pátku.",
  actionItems: [{ text: "Poslat to v pátek", assignee: "Anna", ref: 1 }],
  topics: [{ heading: "Termín", points: [{ text: "Rozhodnuto: pátek.", ref: 1 }] }],
};
const llm: LlmClient = { completeJson: () => Promise.resolve(REPLY) };

/** Runs the queued work until the meeting has this status and nothing is left to do. */
async function processUntil(
  { db, audioFiles, now }: TestApp,
  meetingId: string,
  status: string,
  clients = { stt, llm },
) {
  const runner = await startJobRunner({
    db,
    now,
    handlers: {
      transcribe: createTranscribeHandler({ db, audioFiles, now, stt: clients.stt }),
      mix: createMixHandler(db, audioFiles),
      summarize: createSummarizeHandler(db, clients.llm, now),
    },
    concurrency: { transcribe: 1, mix: 1, summarize: 1 },
  });
  try {
    await vi.waitFor(
      async () => {
        const meeting = await db
          .selectFrom("meeting")
          .select("status")
          .where("id", "=", meetingId)
          .executeTakeFirstOrThrow();
        expect(meeting.status).toBe(status);
        expect(await db.selectFrom("job").select("kind").execute()).toEqual([]);
      },
      { timeout: 15_000, interval: 50 },
    );
  } finally {
    await runner.stop();
  }
}

/** A processed meeting of Anna's, five seconds long. */
async function arrangeReadyMeeting() {
  const app = await createTestApp();
  const anna = await app.signUp("Anna");
  const take = await startRecording(anna);
  await anna.ok("PUT", uploadPath(take, 0), tone());
  await finishRecording(anna, take);
  await processUntil(app, take.meetingId, "ready");
  const path = `/meetings/${take.meetingId}`;
  const read = () => anna.ok<Meeting>("GET", path);
  return { app, anna, take, path, read, sharedPath: await sharedPathOf(read) };
}

const sharedPathOf = async (read: () => Promise<Meeting>) =>
  `/shared/${tokenOf((await read()).share.url)}`;

test("a recorded call becomes a transcript, a summary and playable audio", async () => {
  const app = await createTestApp();
  const anna = await app.signUp("Anna");
  const take = await startRecording(anna);
  await anna.ok("PUT", uploadPath(take, 0), tone());
  await anna.ok("PUT", uploadPath(take, 0, 10_000, "remote-0").replace("/0?", "/1?"), tone());
  await anna.ok("POST", `/takes/${take.takeId}/activity`, {
    untilMs: 15_000,
    participants: [
      { deviceId: "d1", name: "Anna Nová" },
      { deviceId: "d2", name: "Boris Malý" },
      { deviceId: "d3", name: "Tichá Dana" },
    ],
    speaking: [
      { deviceId: "d1", startMs: 500, endMs: 5300 },
      { deviceId: "d2", startMs: 10_500, endMs: 15_300 },
    ],
  });
  await finishRecording(anna, take);

  await processUntil(app, take.meetingId, "ready");

  expect(await anna.ok("GET", `/meetings/${take.meetingId}`)).toMatchObject({
    title: "Páteční zásilka",
    durationMs: 15_000,
    hasAudio: true,
    transcript: [
      { speaker: "Anna Nová", startMs: 0, text: "Pošlu to v pátek." },
      { speaker: "Boris Malý", startMs: 10_000 },
    ],
    summary: { overview: REPLY.overview, actionItems: [{ atMs: 0, done: false }] },
  });
  expect(await anna.ok("GET", "/meetings")).toMatchObject([
    {
      people: ["Anna Nová", "Boris Malý", "Tichá Dana"],
      topics: ["Termín"],
      share: { access: "none" },
    },
  ]);
  const part = await anna.send("GET", `/meetings/${take.meetingId}/audio`, undefined, {
    range: "bytes=0-99",
  });
  expect(part.status).toBe(206);
  expect(part.headers.get("content-type")).toBe("audio/mp4");
  expect((await part.arrayBuffer()).byteLength).toBe(100);
});

test("activity beyond the limits of a meeting is ignored, and the recording goes on", async () => {
  const { db, signUp } = await createTestApp();
  const anna = await signUp("Anna");
  const take = await startRecording(anna);
  const { maxDevices } = settings.recording;
  const speak = (deviceId: string, startMs = 0) => ({ deviceId, startMs, endMs: startMs + 1000 });
  const send = (participants: { deviceId: string; name: string }[], speaking: Span[]) =>
    anna.ok("POST", `/takes/${take.takeId}/activity`, { untilMs: 60_000, participants, speaking });
  const devices = Array.from({ length: maxDevices - 1 }, (_, i) => `d${i}`);

  await send(
    [],
    devices.map((deviceId) => speak(deviceId)),
  );
  await send(
    [
      { deviceId: "last", name: "Boris" },
      { deviceId: "beyond", name: "Cyril" },
    ],
    [speak("beyond"), speak("d0", 5000)],
  );

  const names = await db.selectFrom("participant").select("name").execute();
  expect(names).toEqual([{ name: "Boris" }]);
  const spans = db.selectFrom("speakingSpan").select("startMs");
  expect(await spans.where("deviceId", "=", "beyond").execute()).toEqual([]);
  expect(await spans.where("deviceId", "=", "d0").execute()).toHaveLength(2);
  await anna.ok("PUT", uploadPath(take, 0), tone());
});

test("speaking beyond the limit of a meeting is ignored", async () => {
  const { db, signUp } = await createTestApp();
  const anna = await signUp("Anna");
  const { meetingId, takeId } = await startRecording(anna);
  const { maxSpeakingSpans } = settings.recording;
  await sql`
    with recursive n(i) as (select 1 union all select i + 1 from n where i < ${maxSpeakingSpans - 1})
    insert into speaking_span (meeting_id, device_id, start_ms, end_ms)
    select ${meetingId}, 'd1', i, i + 1 from n`.execute(db);

  const speaking = [1, 2].map((i) => ({
    deviceId: "d2",
    startMs: i * 1000,
    endMs: i * 1000 + 500,
  }));
  await anna.ok("POST", `/takes/${takeId}/activity`, { untilMs: 5000, participants: [], speaking });

  const kept = db.selectFrom("speakingSpan").select("startMs").where("deviceId", "=", "d2");
  expect(await kept.execute()).toEqual([{ startMs: 1000 }]);
});

test("a long name is shortened, and a position no call reaches is refused", async () => {
  const { db, signUp } = await createTestApp();
  const anna = await signUp("Anna");
  const take = await startRecording(anna);
  const activity = { untilMs: 1000, participants: [], speaking: [] };
  const path = `/takes/${take.takeId}/activity`;

  const participants = [{ deviceId: "d1", name: "a".repeat(300) }];
  await anna.ok("POST", path, { ...activity, participants });
  const { name } = await db.selectFrom("participant").select("name").executeTakeFirstOrThrow();
  expect(name).toHaveLength(200);

  const tooFar = settings.recording.maxHours * 60 * MINUTE_MS + 1;
  const spans = [
    { deviceId: "d1", startMs: tooFar, endMs: 0 },
    { deviceId: "d1", startMs: 0, endMs: tooFar },
  ];
  for (const refused of [
    await anna.send("PUT", uploadPath(take, 0, tooFar), tone()),
    await anna.send("POST", path, { ...activity, untilMs: tooFar }),
    ...(await Promise.all(
      spans.map((span) => anna.send("POST", path, { ...activity, speaking: [span] })),
    )),
  ]) {
    expect(refused.status).toBe(400);
  }
});

test.each([100, 70_000])("%i invalid participants get a short explanation", async (length) => {
  const { signUp } = await createTestApp();
  const anna = await signUp("Anna");
  const response = await anna.send("POST", "/takes/1/activity", {
    untilMs: 0,
    participants: Array.from({ length }, () => ({})),
    speaking: [],
  });

  expect(response.status).toBe(400);
  const message = await response.text();
  expect(message).toContain("participants[0]");
  expect(message.length).toBeLessThan(1000);
});

test("a server short of disk space takes the audio once there is room again", async () => {
  const { disk, signUp } = await createTestApp();
  const anna = await signUp("Anna");
  const take = await startRecording(anna);

  disk.freeBytes = settings.recording.minFreeDiskBytes - 1;
  const refused = await anna.send("PUT", uploadPath(take, 0), tone());
  // The extension tries again only after a 5xx.
  expect(refused.status).toBe(507);
  expect(await refused.json()).toMatchObject({ code: "storage_full" });

  disk.freeBytes = settings.recording.minFreeDiskBytes;
  await anna.ok("PUT", uploadPath(take, 0), tone());
});

test("a second person cannot record the same call, but can record another", async () => {
  const { signUp } = await createTestApp();
  const [anna, boris] = [await signUp("Anna"), await signUp("Boris")];
  const take = await startRecording(anna);

  const refused = await boris.send("POST", "/recordings", createStart());
  expect(refused.status).toBe(409);
  expect(await refused.json()).toMatchObject({ code: "already_recording" });
  expect((await startRecording(boris, "xyz-xyzx-xyz")).meetingId).not.toBe(take.meetingId);

  await finishRecording(anna, take);
  expect((await startRecording(boris)).meetingId).not.toBe(take.meetingId);
});

test("after a reload of the Meet tab, the same meeting goes on at the right time", async () => {
  const { signUp, advance } = await createTestApp();
  const anna = await signUp("Anna");
  const first = await startRecording(anna);
  advance({ seconds: 60 });
  // Closing or reloading the tab ends the take.
  await finishRecording(anna, first);
  advance({ seconds: 30 });

  const second = await startRecording(anna);
  await anna.ok("PUT", uploadPath(second, 0), tone());

  expect(second.meetingId).toBe(first.meetingId);
  expect(await anna.ok("GET", `/meetings/${first.meetingId}`)).toMatchObject({
    ...{ status: "recording", durationMs: 90_000 + CHUNK_MS },
  });

  advance({ milliseconds: CHUNK_MS });
  await anna.ok("POST", `/takes/${second.takeId}/finish`);
  advance({ minutes: settings.recording.resumeWithinMinutes, seconds: 1 });
  expect((await startRecording(anna)).meetingId).not.toBe(first.meetingId);
});

test("a take does not join a meeting that began more than a day ago, even one that goes on", async () => {
  const app = await createTestApp();
  const anna = await app.signUp("Anna");
  const old = await startLate(anna, 2 * DAY_MS, { isOver: false });
  await anna.ok("PUT", uploadPath(old, 0), tone());

  const today = await startRecording(anna);
  await anna.ok("PUT", uploadPath(today, 0), tone());
  // What the old one still had to send.
  await anna.ok("PUT", uploadPath(old, 1), tone());
  await finishRecording(anna, old);

  expect(today.meetingId).not.toBe(old.meetingId);
  expect(await anna.ok("GET", `/meetings/${today.meetingId}`)).toMatchObject({
    ...{ status: "recording", durationMs: CHUNK_MS },
  });
  await finishRecording(anna, today);
  await processUntil(app, old.meetingId, "ready");
  expect(await anna.ok("GET", `/meetings/${old.meetingId}`)).toMatchObject({
    durationMs: settings.recording.minSeconds * 1000,
  });
});

test("a call recorded again after its meeting was shared becomes a private meeting", async () => {
  const { signUp } = await createTestApp();
  const [anna, boris] = [await signUp("Anna"), await signUp("Boris")];
  const first = await startRecording(anna);
  await anna.ok("PUT", `/meetings/${first.meetingId}/readers/${await idOf(boris)}`);

  // The tab was reloaded, and the end of the first take has not arrived yet.
  const second = await startRecording(anna);
  await anna.ok("PUT", uploadPath(first, 0), tone());
  await finishRecording(anna, first);
  await anna.ok("PUT", uploadPath(second, 0), tone());
  await finishRecording(anna, second);
  await anna.ok("PUT", `/meetings/${second.meetingId}/share`, { access: "anyone" });
  const third = await startLate(anna, 1000);

  expect(new Set([first, second, third].map(({ meetingId }) => meetingId)).size).toBe(3);
  expect(await boris.ok("GET", "/meetings")).toMatchObject([{ id: first.meetingId }]);
  expect(await anna.ok("GET", `/meetings/${first.meetingId}`)).toMatchObject({
    status: "transcribing",
  });
  expect(await anna.ok("GET", `/meetings/${third.meetingId}`)).toMatchObject({
    share: { access: "none", readers: [] },
  });
});

const keepAudioForDays = (app: TestApp, audioDays: number) =>
  app.db.updateTable("serverSettings").set({ audioDays }).execute();

test("a recording that waited in the browser becomes a meeting at the time of its call", async () => {
  const app = await createTestApp();
  const anna = await app.signUp("Anna");
  await keepAudioForDays(app, 30);
  // Longer than audio is kept, which must not delete it before it is heard.
  const take = await startLate(anna, 40 * DAY_MS);
  await anna.ok("PUT", uploadPath(take, 0), tone());
  await sweep(app.db, app.audioFiles, app.now());
  await anna.ok("PUT", uploadPath(take, 1), tone());
  await finishRecording(anna, take);
  await processUntil(app, take.meetingId, "ready");

  expect(await anna.ok("GET", `/meetings/${take.meetingId}`)).toMatchObject({
    ...{ startedAt: "2026-09-23T09:00:00.000Z", hasAudio: true },
    transcript: [{ startMs: 0 }],
  });
});

test("a late recording is processed even when its browser disappears before the end", async () => {
  const app = await createTestApp();
  const anna = await app.signUp("Anna");
  const take = await startLate(anna, DAY_MS);
  await anna.ok("PUT", uploadPath(take, 0), tone());

  app.advance({ minutes: settings.recording.abandonAfterMinutes, seconds: 1 });
  await sweep(app.db, app.audioFiles, app.now());
  await processUntil(app, take.meetingId, "ready");

  const { transcript } = await anna.ok<Meeting>("GET", `/meetings/${take.meetingId}`);
  expect(transcript).toHaveLength(1);
});

test("a start sent again, or taken up late by a server that hung, changes nothing", async () => {
  const app = await createTestApp();
  const [anna, boris] = [await app.signUp("Anna"), await app.signUp("Boris")];
  const start = createStart();
  const take = await sendStart(anna, start);
  const late = { ageMs: 2 * MINUTE_MS, isOver: false, userId: null };

  for (let i = 0; i < 2; i++) expect(await sendStart(anna, { ...start, late })).toEqual(take);

  expect(await anna.ok("GET", "/meetings")).toMatchObject([
    { startedAt: "2026-11-02T08:58:00.000Z" },
  ]);
  expect(await app.db.selectFrom("take").select("id").execute()).toHaveLength(1);
  expect((await boris.send("POST", "/recordings", { ...start, late })).status).toBe(403);

  // The same with a take that continues the meeting.
  await finishRecording(anna, take);
  app.advance({ minutes: 1 });
  const more = createStart();
  await sendStart(anna, more);
  await sendStart(anna, { ...more, late });
  await anna.ok("PUT", uploadPath(more, 0), tone());
  expect(await anna.ok("GET", "/meetings")).toMatchObject([
    { startedAt: "2026-11-02T08:58:00.000Z", durationMs: MINUTE_MS + CHUNK_MS },
  ]);
});

test("a late recording waits for the account that made it", async () => {
  const { signUp } = await createTestApp();
  const [anna, boris] = [await signUp("Anna"), await signUp("Boris")];
  const { id: userId } = await anna.ok<{ id: number }>("GET", "/me");
  const start = createStart({ ageMs: DAY_MS, isOver: true, userId });

  // Not "signed out" or "not found": the extension keeps it, and goes on with other recordings.
  expect((await boris.send("POST", "/recordings", start)).status).toBe(403);
  await sendStart(anna, start);
});

test("while a colleague records the call, a late recording is kept as a meeting of its own", async () => {
  const { signUp } = await createTestApp();
  const [anna, boris] = [await signUp("Anna"), await signUp("Boris")];
  const theirs = await startRecording(boris);

  // One of this call, and one of last week's under the same code.
  for (const late of [{ isOver: false }, { isOver: true }]) {
    const take = await startLate(anna, late.isOver ? 7 * DAY_MS : MINUTE_MS, late);
    expect(take.meetingId).not.toBe(theirs.meetingId);
    await finishRecording(anna, take);
  }

  expect(await anna.ok("GET", "/meetings")).toHaveLength(2);
  expect(await boris.ok("GET", `/meetings/${theirs.meetingId}`)).toMatchObject({
    status: "recording",
  });
});

test("a late recording neither joins the call that goes on now nor ends it", async () => {
  const { signUp } = await createTestApp();
  const anna = await signUp("Anna");
  const yesterday = await startLate(anna, DAY_MS);
  await anna.ok("PUT", uploadPath(yesterday, 0), tone());
  const today = await startRecording(anna);
  await finishRecording(anna, yesterday);

  expect(today.meetingId).not.toBe(yesterday.meetingId);
  expect(await anna.ok("GET", `/meetings/${today.meetingId}`)).toMatchObject({
    status: "recording",
  });
});

test("a start whose answer got lost belongs to whoever made it, whatever the browser remembers", async () => {
  const { signUp } = await createTestApp();
  const [anna, boris] = [await signUp("Anna"), await signUp("Boris")];
  const { id: userId } = await anna.ok<{ id: number }>("GET", "/me");
  const start = createStart();
  const take = await sendStart(boris, start);
  const again = { ...start, late: { ageMs: 5000, isOver: false, userId } };

  expect(await sendStart(boris, again)).toEqual(take);
  expect((await anna.send("POST", "/recordings", again)).status).toBe(403);
});

test("a late take does not join a meeting whose audio has expired, which would refuse it", async () => {
  const { app, anna, take, read } = await arrangeReadyMeeting();
  await keepAudioForDays(app, 30);
  app.advance({ hours: 31 * 24 });
  await sweep(app.db, app.audioFiles, app.now());
  expect(await read()).toMatchObject({ audioDeleted: true });

  const late = await startLate(anna, 31 * DAY_MS - MINUTE_MS);
  expect(late.meetingId).not.toBe(take.meetingId);
  await anna.ok("PUT", uploadPath(late, 0), tone());
});

test("a late recording of unknown age is not mixed into the call that goes on now", async () => {
  const { signUp } = await createTestApp();
  const anna = await signUp("Anna");
  const today = await startRecording(anna);
  for (const isOver of [true, false]) {
    expect((await startLate(anna, null, { isOver })).meetingId).not.toBe(today.meetingId);
  }
});

test("takes that waited together join into one meeting, at the right times", async () => {
  const { signUp } = await createTestApp();
  const anna = await signUp("Anna");
  const first = await startLate(anna, 10 * MINUTE_MS);
  await finishRecording(anna, first);
  const second = await startLate(anna, 9 * MINUTE_MS, { isOver: false });
  await anna.ok("PUT", uploadPath(second, 0), tone());

  expect(second.meetingId).toBe(first.meetingId);
  expect(await anna.ok("GET", `/meetings/${first.meetingId}`)).toMatchObject({
    ...{ status: "recording", durationMs: MINUTE_MS + CHUNK_MS },
  });
});

test("a late recording that is too short is not kept, and a wrong clock is not believed", async () => {
  const { signUp } = await createTestApp();
  const anna = await signUp("Anna");
  const short = await startLate(anna, DAY_MS);
  await anna.ok("PUT", uploadPath(short, 0), tone());
  expect(await anna.ok("POST", `/takes/${short.takeId}/finish`)).toEqual({ discarded: true });

  await startLate(anna, Date.now());

  expect(await anna.ok("GET", "/meetings")).toMatchObject([
    { startedAt: "2026-11-02T09:00:00.000Z" },
  ]);
});

test("search finds what was said in one's own meetings, without exact accents", async () => {
  const { app, anna, take } = await arrangeReadyMeeting();
  const search = (client: TestClient, words: string) =>
    client.ok<{ meetingId: string }[]>("GET", `/transcripts/search?words=${words}`);

  expect(await search(anna, "patek%20POSLU")).toMatchObject([
    {
      ...{ meetingId: take.meetingId, title: "Páteční zásilka", startMs: 0 },
      ...{ speaker: "Anna", text: "Pošlu to v pátek." },
    },
  ]);
  expect(await search(anna, "patek%20sobota")).toEqual([]);
  expect(await search(anna, "%25")).toEqual([]);
  expect(await search(await app.signUp("Boris"), "patek")).toEqual([]);
});

test("the transcript is shown once it is complete and its speakers have names", async () => {
  const app = await createTestApp();
  const anna = await app.signUp("Anna");
  const take = await startRecording(anna);
  await anna.ok("PUT", uploadPath(take, 0), tone());
  app.advance({ seconds: settings.transcription.duringCallEverySeconds });
  await processUntil(app, take.meetingId, "recording");

  expect(await app.db.selectFrom("segment").select("text").execute()).toHaveLength(1);
  expect((await anna.ok<Meeting>("GET", `/meetings/${take.meetingId}`)).transcript).toEqual([]);
});

test("nobody can add audio to somebody else's recording", async () => {
  const { signUp } = await createTestApp();
  const [anna, boris] = [await signUp("Anna"), await signUp("Boris")];
  const take = await startRecording(anna);

  // Not "not found", which would make the extension throw the audio away.
  expect((await boris.send("PUT", uploadPath(take, 0), tone())).status).toBe(403);
  expect((await boris.send("POST", `/takes/${take.takeId}/finish`)).status).toBe(403);
});

test("a meeting is private to its owner until they share it", async () => {
  const { app, anna, path, sharedPath } = await arrangeReadyMeeting();
  const [colleague, stranger] = [await app.signUp("Boris"), app.createClient()];
  const status = async (client: TestClient, url: string) => (await client.send("GET", url)).status;

  for (const suffix of ["", "/audio"]) {
    expect(await status(colleague, path + suffix)).toBe(404);
    expect(await status(stranger, path + suffix)).toBe(401);
    expect(await status(colleague, sharedPath + suffix)).toBe(404);
    expect(await status(stranger, sharedPath + suffix)).toBe(404);
  }
  expect(await colleague.ok("GET", "/meetings")).toEqual([]);

  await anna.ok("PUT", `${path}/share`, { access: "members" });
  for (const suffix of ["", "/audio"]) {
    expect(await status(colleague, sharedPath + suffix)).toBe(200);
    expect(await status(stranger, sharedPath + suffix)).toBe(401);
  }

  await anna.ok("PUT", `${path}/share`, { access: "anyone" });
  for (const suffix of ["", "/audio"]) {
    expect(await status(stranger, sharedPath + suffix)).toBe(200);
  }

  await anna.ok("PUT", `${path}/share`, { access: "none" });
  expect(await status(stranger, sharedPath)).toBe(404);
});

const idOf = async (client: TestClient) => (await client.ok<{ id: number }>("GET", "/me")).id;

test("somebody the owner adds has the meeting among theirs, for reading only", async () => {
  const { app, anna, path, sharedPath, read } = await arrangeReadyMeeting();
  const [boris, cyril] = [await app.signUp("Boris"), await app.signUp("Cyril")];
  const readerPath = `${path}/readers/${await idOf(boris)}`;
  const itemId = (await read()).summary?.actionItems[0]?.id ?? 0;
  const words = (await read()).transcript[0]?.text ?? "";
  const search = `/transcripts/search?${new URLSearchParams({ words }).toString()}`;

  await anna.ok("PUT", readerPath);

  for (const address of [path, `${path}/audio`, sharedPath, `${sharedPath}/audio`]) {
    expect((await boris.send("GET", address)).status).toBe(200);
    expect((await cyril.send("GET", address)).status).toBe(404);
  }
  expect(await boris.ok("GET", "/meetings")).toMatchObject([{ ownerName: "Anna", share: null }]);
  expect(await boris.ok("GET", path)).toMatchObject({ ownerName: "Anna", share: null });
  expect(await boris.ok("GET", search)).toMatchObject([{ sharedBy: "Anna" }]);
  expect(await anna.ok("GET", search)).toMatchObject([{ sharedBy: null }]);
  for (const [client, other, count] of [
    [anna, boris, 1],
    [boris, anna, 1],
    [anna, cyril, 0],
    [boris, cyril, 0],
  ] as const) {
    const quotes = await client.ok("GET", `${search}&person=${await idOf(other)}`);
    expect(quotes).toHaveLength(count);
  }
  // Their link asks to sign in: it may be one of them.
  expect((await app.createClient().send("GET", sharedPath)).status).toBe(401);
  expect(await cyril.ok("GET", search)).toEqual([]);
  expect(await boris.ok("GET", "/action-items?done=false")).toMatchObject({ items: [] });
  const attempts = [
    boris.send("PUT", `${path}/title`, { title: "Jiný název" }),
    boris.send("PUT", `${path}/share`, { access: "anyone" }),
    boris.send("PUT", `${path}/readers/${await idOf(cyril)}`),
    boris.send("GET", `${path}/colleagues`),
    boris.send("PUT", `${path}/action-items/${itemId}`, { done: true }),
    boris.send("POST", `${path}/reprocess`, { from: "summary" }),
    boris.send("DELETE", path),
    cyril.send("DELETE", readerPath),
  ];
  expect((await Promise.all(attempts)).map(({ status }) => status)).toEqual(
    attempts.map(() => 404),
  );
  expect(await read()).toMatchObject({ share: { readers: [{ name: "Boris" }] } });
});

test("a reader stops seeing the meeting when the owner removes them, or they do", async () => {
  const { app, anna, path } = await arrangeReadyMeeting();
  const boris = await app.signUp("Boris");
  const readerPath = `${path}/readers/${await idOf(boris)}`;

  for (const client of [anna, boris]) {
    await anna.ok("PUT", readerPath);
    expect(await boris.ok("GET", "/meetings")).toHaveLength(1);
    await client.ok("DELETE", readerPath);
    expect(await boris.ok("GET", "/meetings")).toEqual([]);
    expect((await boris.send("GET", path)).status).toBe(404);
    expect((await boris.send("GET", `${path}/audio`)).status).toBe(404);
  }
  expect(await anna.ok("GET", "/meetings")).toHaveLength(1);
});

test("the people and the link are two ways in, and closing one leaves the other", async () => {
  const { app, anna, path, sharedPath } = await arrangeReadyMeeting();
  const boris = await app.signUp("Boris");
  const readerPath = `${path}/readers/${await idOf(boris)}`;
  const statuses = async () => [
    (await boris.send("GET", path)).status,
    (await boris.send("GET", sharedPath)).status,
  ];
  await anna.ok("PUT", readerPath);
  await anna.ok("PUT", `${path}/share`, { access: "members" });

  await anna.ok("DELETE", readerPath);
  expect(await statuses()).toEqual([404, 200]);
  await anna.ok("PUT", readerPath);
  await anna.ok("PUT", `${path}/share`, { access: "none" });
  expect(await statuses()).toEqual([200, 200]);
});

test("people of the names Meet showed are suggested, and nobody without access", async () => {
  const { app, anna, path } = await arrangeReadyMeeting();
  const meetingId = tokenOf(path);
  await app.signUp("Boris");
  const former = await app.signUp("Cyril");
  const formerId = await idOf(former);
  await app.db.updateTable("user").set({ name: "Jan Novák" }).where("name", "=", "Boris").execute();
  await app.db
    .insertInto("participant")
    .values({ meetingId, deviceId: "jan", name: "jan  NOVÁK" })
    .execute();
  await app.db
    .updateTable("user")
    .set({ deactivatedAt: "2026-11-02T09:00:00Z" })
    .where("id", "=", formerId)
    .execute();

  expect(await anna.ok("GET", `${path}/colleagues`)).toMatchObject([
    { name: "Jan Novák", wasInCall: true },
  ]);
  for (const name of ["Jan Novak", "Novák Jan"]) {
    await app.db.updateTable("participant").set({ name }).where("deviceId", "=", "jan").execute();
    expect(await anna.ok("GET", `${path}/colleagues`)).toMatchObject([{ wasInCall: false }]);
  }
  await app.db
    .updateTable("participant")
    .set({ name: "Jan Novák" })
    .where("deviceId", "=", "jan")
    .execute();
  expect((await anna.send("PUT", `${path}/readers/${formerId}`)).status).toBe(404);

  // It may have been the owner whom Meet showed under that name.
  await anna.signIn({ email: "anna@example.com", name: "Jan Novák" });
  expect(await anna.ok("GET", `${path}/colleagues`)).toMatchObject([{ wasInCall: false }]);
});

test("a meeting names also those who said nothing, for visitors of its link too", async () => {
  const { app, anna, path, sharedPath } = await arrangeReadyMeeting();
  await anna.ok("PUT", `${path}/share`, { access: "anyone" });
  await app.db
    .insertInto("participant")
    .values({ meetingId: tokenOf(path), deviceId: "petr", name: "Petr Tichý" })
    .execute();

  type People = { people: string[] };
  expect((await anna.ok<People>("GET", path)).people).toContain("Petr Tichý");
  expect((await app.createClient().ok<People>("GET", sharedPath)).people).toContain("Petr Tichý");
});

test("what a deactivated colleague shared stays shared", async () => {
  const { app, anna, path, sharedPath } = await arrangeReadyMeeting();
  const [boris, admin] = [await app.signUp("Boris"), await app.signUp("Dana", { isAdmin: true })];
  await anna.ok("PUT", `${path}/readers/${await idOf(boris)}`);
  await anna.ok("PUT", `${path}/share`, { access: "anyone" });

  await admin.ok("PUT", `/users/${await idOf(anna)}/active`, { isActive: false });

  expect((await anna.send("GET", path)).status).toBe(401);
  expect((await boris.send("GET", path)).status).toBe(200);
  expect((await app.createClient().send("GET", sharedPath)).status).toBe(200);
  expect((await admin.send("GET", path)).status).toBe(404);
});

test("the recorder learns when the notes are ready, others learn nothing", async () => {
  const { app, anna, path } = await arrangeReadyMeeting();

  expect(await anna.ok("GET", `${path}/progress`)).toEqual({
    ...{ status: "ready", title: "Páteční zásilka", hasNotes: true },
  });
  expect((await (await app.signUp("Boris")).send("GET", `${path}/progress`)).status).toBe(404);
});

test("tasks from all meetings are listed, checked off and removed by their owner only", async () => {
  type Items = { items: { id: number; meetingTitle: string }[]; hasMore: boolean };
  const { app, anna, path } = await arrangeReadyMeeting();
  const list = (client: TestClient, done: boolean) =>
    client.ok<Items>("GET", `/action-items?done=${String(done)}`);
  const [item] = (await list(anna, false)).items;
  if (item == null) throw new Error("The summary has a task");
  expect(item).toMatchObject({ text: "Poslat to v pátek", meetingTitle: "Páteční zásilka" });
  expect((await list(await app.signUp("Boris"), false)).items).toEqual([]);

  await anna.ok("PUT", `${path}/action-items/${item.id}`, { done: true });
  expect((await list(anna, false)).items).toEqual([]);
  expect((await list(anna, true)).items).toHaveLength(1);
  expect(await anna.ok("GET", "/meetings")).toMatchObject([{ openActionItems: 0 }]);

  await anna.ok("DELETE", `${path}/action-items/${item.id}`);
  expect((await list(anna, true)).items).toEqual([]);
});

test("a visitor of a shared link cannot change anything or learn who may open it", async () => {
  const { app, anna, path, sharedPath, read } = await arrangeReadyMeeting();
  await anna.ok("PUT", `${path}/share`, { access: "anyone" });
  const colleague = await app.signUp("Boris");
  const itemId = (await read()).summary?.actionItems[0]?.id ?? 0;

  expect(await colleague.ok("GET", sharedPath)).not.toHaveProperty("share");
  const attempts = [
    colleague.send("PUT", `${path}/title`, { title: "Jiný název" }),
    colleague.send("PUT", `${path}/share`, { access: "none" }),
    colleague.send("PUT", `${path}/action-items/${itemId}`, { done: true }),
    colleague.send("DELETE", `${path}/action-items/${itemId}`),
    colleague.send("POST", `${path}/reprocess`, { from: "summary" }),
    colleague.send("DELETE", path),
  ];
  expect((await Promise.all(attempts)).map((response) => response.status)).toEqual(
    attempts.map(() => 404),
  );
});

test("deleting a meeting deletes its audio and ends its link", async () => {
  const { app, anna, path, sharedPath, take } = await arrangeReadyMeeting();
  await anna.ok("PUT", `${path}/share`, { access: "anyone" });

  await anna.ok("DELETE", path);

  expect((await app.createClient().send("GET", sharedPath)).status).toBe(404);
  await expect(app.audioFiles.readChunk(take.meetingId, take.takeId, 0)).rejects.toThrow("ENOENT");
});

test("a meeting is deleted even when its files cannot be right away", async () => {
  const { app, anna, path } = await arrangeReadyMeeting();
  vi.spyOn(app.audioFiles, "deleteAll").mockRejectedValue(new Error("Disk error"));

  await anna.ok("DELETE", path);

  expect(await anna.ok("GET", "/meetings")).toEqual([]);
});

test("each transcription turn takes the earliest pending slices and finishes every channel", async () => {
  const app = await createTestApp();
  const { db, now } = app;
  const anna = await app.signUp("Anna");
  const take = await startRecording(anna);
  const transcribe = createTranscribeHandler({ ...app, stt });
  const signal = new AbortController().signal;
  // This channel starts first, but its next slice is the last one due.
  await anna.ok("PUT", uploadPath(take, 0), tone());
  await anna.ok("PUT", uploadPath(take, 1, MINUTE_MS), tone());
  await transcribe(take.meetingId, signal);
  for (let i = 1; i <= 8; i++) {
    await anna.ok("PUT", uploadPath(take, i + 1, i * CHUNK_MS, `remote-${i}`), tone());
  }
  await finishRecording(anna, take);

  const job = await claimJob(db, "transcribe", now());
  if (job == null) throw new Error("Missing transcription job");
  await transcribe(take.meetingId, signal);
  await completeJob(db, job);
  const starts = async () =>
    (await db.selectFrom("segment").select("startMs").orderBy("startMs").execute()).map(
      ({ startMs }) => startMs,
    );
  const first = [0, 5000, 10000, 15000, 20000, 25000, 30000, 35000, 40000];
  expect(await starts()).toEqual(first);
  await processUntil(app, take.meetingId, "ready");
  expect(await starts()).toEqual([...first, MINUTE_MS]);
});

test("unfinished speech on many channels neither holds up finished speech nor gets lost", async () => {
  const app = await createTestApp();
  const { db, now } = app;
  const anna = await app.signUp("Anna");
  const take = await startRecording(anna);
  const { channelsPerTurn, duringCallEverySeconds } = settings.transcription;
  for (let i = 0; i < channelsPerTurn; i++) {
    await anna.ok("PUT", uploadPath(take, 2 * i, 0, `remote-${i}`), tone());
    await anna.ok("PUT", uploadPath(take, 2 * i + 1, CHUNK_MS, `remote-${i}`), tone());
  }
  // Begins after the others, but a pause has ended its first sentence.
  const seq = 2 * channelsPerTurn;
  await anna.ok("PUT", uploadPath(take, seq, 1000, "paused"), tone());
  await anna.ok("PUT", uploadPath(take, seq + 1, 6500, "paused"), tone());
  const listen = vi.fn(() => Promise.resolve({ segments: [], consumedMs: 0 }));
  const transcribe = createTranscribeHandler({ ...app, stt: { transcribe: listen } });
  const turn = async () => {
    const job = await claimJob(db, "transcribe", now());
    if (job == null) throw new Error("Missing transcription job");
    await transcribe(take.meetingId, new AbortController().signal);
    await completeJob(db, job);
  };

  app.advance({ seconds: duringCallEverySeconds });
  await turn();
  const paused = db.selectFrom("channelProgress").where("channel", "=", "paused");
  expect(await paused.select("transcribedUntilMs").executeTakeFirst()).toEqual({
    transcribedUntilMs: 1000 + CHUNK_MS,
  });
  await turn();
  expect(listen).toHaveBeenCalledTimes(2 * channelsPerTurn);
  // Nothing gets further before more audio arrives.
  expect(await claimJob(db, "transcribe", now())).toBeNull();

  await finishRecording(anna, take);
  await processUntil(app, take.meetingId, "ready");
  const heard = await db.selectFrom("segment").select("channel").distinct().execute();
  expect(heard).toHaveLength(channelsPerTurn + 1);
});

/**
 * A recorded meeting with its audio transcribed, and the last step of its transcript: naming the
 * speakers. `meanwhile` happens in the middle of that step.
 */
async function arrangeLastStep() {
  const app = await createTestApp();
  const anna = await app.signUp("Anna");
  const take = await startRecording(anna);
  await anna.ok("PUT", uploadPath(take, 0), tone());
  await finishRecording(anna, take);
  const transcribe = (db: TestApp["db"]) =>
    createTranscribeHandler({ ...app, db, stt })(take.meetingId, new AbortController().signal);
  await transcribe(app.db);

  const finish = async (meanwhile: () => Promise<unknown>) => {
    let isDone = false;
    const db = app.db.withPlugin({
      transformQuery: ({ node }) => node,
      async transformResult({ result }) {
        if (!isDone && result.rows.some((row) => "ownerName" in row)) {
          isDone = true;
          await meanwhile();
        }
        return result;
      },
    });
    await transcribe(db);
    expect(isDone).toBe(true);
  };
  return { app, anna, take, finish };
}

test("a recording that goes on while its transcript is being finished stays a recording", async () => {
  const { anna, take, finish } = await arrangeLastStep();

  await finish(() => startRecording(anna));

  expect(await anna.ok("GET", `/meetings/${take.meetingId}`)).toMatchObject({
    status: "recording",
  });
});

test("audio that arrives while the transcript is being finished is still transcribed", async () => {
  const { app, anna, take, finish } = await arrangeLastStep();

  await finish(() => anna.ok("PUT", uploadPath(take, 1, 60_000), tone()));
  app.advance({ seconds: settings.transcription.duringCallEverySeconds });
  await processUntil(app, take.meetingId, "ready");

  const { transcript } = await anna.ok<Meeting>("GET", `/meetings/${take.meetingId}`);
  expect(transcript.map(({ startMs }) => startMs)).toEqual([0, 60_000]);
});

test("deleting a meeting while it is being transcribed stops the work quietly", async () => {
  const app = await createTestApp();
  const [anna, boris] = [await app.signUp("Anna"), await app.signUp("Boris")];
  const doomed = await startRecording(anna);
  const other = await startRecording(boris, "xyz-xyzx-xyz");
  for (const [client, take] of [
    [anna, doomed],
    [boris, other],
  ] as const) {
    await client.ok("PUT", uploadPath(take, 0), tone());
    await finishRecording(client, take);
  }

  let isFirst = true;
  await processUntil(app, other.meetingId, "ready", {
    llm,
    stt: {
      async transcribe(...args) {
        if (isFirst) await anna.ok("DELETE", `/meetings/${doomed.meetingId}`);
        isFirst = false;
        return stt.transcribe(...args);
      },
    },
  });

  expect(await anna.ok("GET", "/meetings")).toEqual([]);
});

test("a recording ended after a few seconds is not kept, and the next one starts afresh", async () => {
  const app = await createTestApp();
  const anna = await app.signUp("Anna");
  const mistake = await startRecording(anna);
  await anna.ok("PUT", uploadPath(mistake, 0), tone());
  expect(await anna.ok("POST", `/takes/${mistake.takeId}/finish`)).toEqual({ discarded: true });
  expect(await anna.ok("GET", "/meetings")).toEqual([]);

  app.advance({ seconds: 10 });
  const real = await startRecording(anna);
  expect(real.meetingId).not.toBe(mistake.meetingId);
  await finishRecording(anna, real);

  // Going on for a moment after a longer recording must not throw all of it away.
  app.advance({ seconds: 60 });
  const more = await startRecording(anna);
  expect(more.meetingId).toBe(real.meetingId);
  expect(await anna.ok("POST", `/takes/${more.takeId}/finish`)).toEqual({ discarded: false });
});

test("the end of an old take does not end a newer one", async () => {
  const app = await createTestApp();
  const [anna, boris] = [await app.signUp("Anna"), await app.signUp("Boris")];
  const before = await startRecording(anna);
  // Many of them: their numbers are random, so a mistake about their order shows only sometimes.
  const takes = [before];
  for (let i = 0; i < 8; i++) {
    app.advance({ seconds: 10 });
    takes.push(await startRecording(anna));
  }

  for (const { takeId } of takes.slice(0, -1)) await anna.ok("POST", `/takes/${takeId}/finish`);

  expect(await anna.ok("GET", `/meetings/${before.meetingId}`)).toMatchObject({
    status: "recording",
  });
  const refused = await boris.send("POST", "/recordings", createStart());
  expect(refused.status).toBe(409);
});

test.each(["timeout", "shutdown"])("a mix stops reading within a window on %s", async (reason) => {
  const { db, audioFiles, signUp } = await createTestApp();
  const anna = await signUp("Anna");
  const take = await startRecording(anna);
  await anna.ok("PUT", uploadPath(take, 0), tone());
  await anna.ok("PUT", uploadPath(take, 1), tone());

  const stop = new AbortController();
  const deadline = new AbortController();
  vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(deadline.signal);
  const read = audioFiles.readChunk.bind(audioFiles);
  const reads = vi.spyOn(audioFiles, "readChunk").mockImplementationOnce(async (...args) => {
    const chunk = await read(...args);
    if (reason === "timeout") deadline.abort();
    else stop.abort();
    return chunk;
  });
  const mix = createMixHandler(db, audioFiles);
  await expect(mix(take.meetingId, stop.signal)).rejects.toThrow();
  expect(reads).toHaveBeenCalledTimes(1);
});

test("a mix that takes too long is an attempt that failed", async () => {
  const app = await createTestApp();
  const anna = await app.signUp("Anna");
  const take = await startRecording(anna);
  await anna.ok("PUT", uploadPath(take, 0), tone());
  await enqueueJob(app.db, take.meetingId, "mix", app.now());
  const timeout = new DOMException("Too long", "TimeoutError");
  vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(AbortSignal.abort(timeout));
  const idle = () => Promise.resolve();

  const runner = await startJobRunner({
    ...{ db: app.db, now: app.now },
    handlers: {
      ...{ transcribe: idle, summarize: idle },
      mix: createMixHandler(app.db, app.audioFiles),
    },
    concurrency: { transcribe: 1, mix: 1, summarize: 1 },
  });
  const jobs = app.db.selectFrom("job").select(["state", "attempts"]).where("kind", "=", "mix");
  await vi.waitFor(async () =>
    expect(await jobs.execute()).toEqual([{ state: "queued", attempts: 1 }]),
  );
  await runner.stop();
});

test("an outage leaves the notes budget intact when the model comes back", async () => {
  const { app, take, read } = await arrangeReadyMeeting();
  const { maxNotesPerDay, unavailableRetrySeconds } = settings.jobs;
  const completeJson = vi.fn(llm.completeJson);
  const summarize = createSummarizeHandler(app.db, { completeJson }, app.now);
  const signal = new AbortController().signal;
  await app.db.updateTable("meeting").set({ status: "summarizing", overview: null }).execute();

  for (let i = 0; i <= maxNotesPerDay; i++) {
    completeJson.mockRejectedValueOnce(new ServiceUnavailableError("Out of credit"));
    await expect(summarize(take.meetingId, signal)).rejects.toThrow(ServiceUnavailableError);
    app.advance({ seconds: unavailableRetrySeconds });
  }

  await summarize(take.meetingId, signal);
  expect(await read()).toMatchObject({ status: "ready", summary: { overview: REPLY.overview } });
});

test("the notes budget counts unusable answers and a waiting job resumes tomorrow", async () => {
  const { app, anna, path, take } = await arrangeReadyMeeting();
  const { db, now } = app;
  const completeJson = vi.fn(llm.completeJson);
  const summarize = createSummarizeHandler(db, { completeJson }, now);
  const signal = new AbortController().signal;
  const { maxNotesPerDay } = settings.jobs;
  const meeting = db.updateTable("meeting").where("id", "=", take.meetingId);
  // A bad answer costs credit too.
  completeJson.mockResolvedValueOnce({});
  await meeting.set({ status: "summarizing" }).execute();
  await expect(summarize(take.meetingId, signal)).rejects.toThrow();
  for (let i = 1; i < maxNotesPerDay; i++) {
    await meeting.set({ status: "summarizing" }).execute();
    await summarize(take.meetingId, signal);
  }
  await anna.ok("POST", `${path}/reprocess`, { from: "summary" });

  const idle = () => Promise.resolve();
  const runner = await startJobRunner({
    db,
    now,
    handlers: { transcribe: idle, mix: idle, summarize },
    concurrency: { transcribe: 1, mix: 1, summarize: 1 },
  });
  try {
    const jobs = db.selectFrom("job").select(["state", "attempts"]).where("kind", "=", "summarize");
    await vi.waitFor(async () =>
      expect(await jobs.where("runAfter", ">", formatInstant(now())).execute()).toEqual([
        { state: "queued", attempts: 0 },
      ]),
    );
    expect(completeJson).toHaveBeenCalledTimes(maxNotesPerDay);
    expect(await anna.ok("GET", path)).toMatchObject({ status: "summarizing" });

    app.advance({ hours: 24 });
    await vi.waitFor(async () => expect(await jobs.execute()).toEqual([]));
    expect(completeJson).toHaveBeenCalledTimes(maxNotesPerDay + 1);
    expect(await anna.ok("GET", path)).toMatchObject({ status: "ready" });
  } finally {
    await runner.stop();
  }
});

test("notes can be written again only so many times a day", async () => {
  const { app, anna, path } = await arrangeReadyMeeting();
  const { maxRedosPerDay } = settings.jobs;
  const redo = () => anna.send("POST", `${path}/reprocess`, { from: "summary" });
  const finish = () => app.db.updateTable("meeting").set({ status: "ready" }).execute();

  await anna.ok("POST", `${path}/reprocess`, { from: "summary" });
  // Refused because the notes are being written, so it does not count.
  expect((await redo()).status).toBe(409);
  await finish();
  for (let i = 1; i < maxRedosPerDay; i++) {
    expect((await redo()).status).toBe(204);
    await finish();
  }
  const refused = await redo();
  expect(refused.status).toBe(429);
  expect(await refused.json()).toMatchObject({ code: "redo_limit" });

  app.advance({ hours: 24 });
  expect((await redo()).status).toBe(204);
});

test("writing the notes again keeps the title its owner chose", async () => {
  const { app, anna, path, take, read } = await arrangeReadyMeeting();
  await anna.ok("PUT", `${path}/title`, { title: "Můj název" });

  await anna.ok("POST", `${path}/reprocess`, { from: "summary" });
  const reply = { ...REPLY, overview: "Lepší shrnutí." };
  await processUntil(app, take.meetingId, "ready", {
    stt,
    llm: { completeJson: () => Promise.resolve(reply) },
  });

  expect(await read()).toMatchObject({
    title: "Můj název",
    summary: { overview: "Lepší shrnutí." },
  });
});

test("a call in which nobody speaks ends up ready, without a summary", async () => {
  const app = await createTestApp();
  const anna = await app.signUp("Anna");
  const { meetingId, takeId } = await startRecording(anna);
  await finishRecording(anna, { meetingId, takeId });

  await processUntil(app, meetingId, "ready");

  expect(await anna.ok("GET", `/meetings/${meetingId}`)).toMatchObject({
    ...{ transcript: [], summary: null, hasAudio: false },
  });
});

test("a new transcript without speech takes the old tasks with it", async () => {
  const { app, anna, path, take } = await arrangeReadyMeeting();
  await anna.ok("POST", `${path}/reprocess`, { from: "transcript" });

  await processUntil(app, take.meetingId, "ready", {
    stt: { transcribe: () => Promise.resolve({ segments: [], consumedMs: CHUNK_MS }) },
    llm,
  });

  expect(await anna.ok("GET", "/action-items?done=false")).toMatchObject({ items: [] });
});

test("a meeting keeps its model when the server's changes, until it is transcribed again", async () => {
  const [first, second, third] = settings.transcription.models;
  const app = await createTestApp();
  const anna = await app.signUp("Anna", { isAdmin: true });
  const useModel = (transcriptionModel: string) =>
    anna.ok("PATCH", "/server/settings", { transcriptionModel });
  const usedModels: string[] = [];
  const clients = {
    llm,
    stt: {
      transcribe: (...args: Parameters<SttClient["transcribe"]>) => {
        usedModels.push(args[0].id);
        return stt.transcribe(...args);
      },
    },
  };
  await useModel(second.id);
  const take = await startRecording(anna);
  const path = `/meetings/${take.meetingId}`;
  await anna.ok("PUT", uploadPath(take, 0), tone());
  await useModel(first.id);
  await finishRecording(anna, take);
  await processUntil(app, take.meetingId, "ready", clients);
  expect(await anna.ok("GET", path)).toMatchObject({ transcriptionModel: second.id });

  for (const chosen of [{ transcriptionModel: third.id }, {}]) {
    await anna.ok("POST", `${path}/reprocess`, { from: "transcript", ...chosen });
    await processUntil(app, take.meetingId, "ready", clients);
  }

  expect(usedModels).toEqual([second.id, third.id, first.id]);
  expect(await anna.ok("GET", path)).toMatchObject({ transcriptionModel: first.id });
});

test("old audio is deleted even while the notes wait for DeepSeek", async () => {
  const { app, read, take } = await arrangeReadyMeeting();
  await app.db.updateTable("meeting").set({ status: "summarizing" }).execute();

  await keepAudioForDays(app, 30);
  app.advance({ hours: 31 * 24 });
  await sweep(app.db, app.audioFiles, app.now());

  expect(await read()).toMatchObject({ hasAudio: false, audioDeleted: true });
  // A mix that was still waiting has nothing to work with anymore, which is no failure.
  await createMixHandler(app.db, app.audioFiles)(take.meetingId, new AbortController().signal);
  expect(await read()).toMatchObject({ hasAudio: false });
});

test("audio waiting in a browser cannot end up in a meeting made after a restored backup", async () => {
  const app = await createTestApp();
  const anna = await app.signUp("Anna");
  const lost = await startRecording(anna);
  // The backup is from before the recording.
  await app.db.deleteFrom("meeting").execute();
  await sql`delete from sqlite_sequence where name = 'take'`.execute(app.db);

  const next = await startRecording(anna);

  expect(next.takeId).not.toBe(lost.takeId);
  expect((await anna.send("PUT", uploadPath(lost, 0), tone())).status).toBe(404);
});

test("a recording whose browser disappeared is processed, and late audio is still added", async () => {
  const app = await createTestApp();
  const anna = await app.signUp("Anna");
  const take = await startRecording(anna);
  await anna.ok("PUT", uploadPath(take, 0), tone());
  const read = () => anna.ok<Meeting>("GET", `/meetings/${take.meetingId}`);

  app.advance({ minutes: settings.recording.abandonAfterMinutes });
  await sweep(app.db, app.audioFiles, app.now());
  expect((await read()).status).toBe("recording");
  app.advance({ seconds: 1 });
  await sweep(app.db, app.audioFiles, app.now());
  await processUntil(app, take.meetingId, "ready");
  expect((await read()).transcript).toHaveLength(1);

  // The browser is back after a crash. It sends what it had, and does not know that it was all.
  await anna.ok("PUT", uploadPath(take, 1, 60_000), tone());
  app.advance({ minutes: settings.recording.abandonAfterMinutes, seconds: 1 });
  await sweep(app.db, app.audioFiles, app.now());
  await processUntil(app, take.meetingId, "ready");
  expect((await read()).transcript.map(({ startMs }) => startMs)).toEqual([0, 60_000]);
});

test("late audio is added to the recording people play", async () => {
  const { app, anna, take, path } = await arrangeReadyMeeting();
  const size = async () => (await (await anna.send("GET", `${path}/audio`)).blob()).size;
  const sizeBefore = await size();

  await anna.ok("PUT", uploadPath(take, 1), tone());
  app.advance({ seconds: settings.transcription.duringCallEverySeconds });
  await processUntil(app, take.meetingId, "ready");

  expect(await size()).toBeGreaterThan(sizeBefore * 1.5);
});

test("audio is deleted when it is old, the transcript and the notes stay", async () => {
  const { app, anna, path, read } = await arrangeReadyMeeting();
  const days = 3;
  const admin = await app.signUp("Dana", { isAdmin: true });
  await admin.ok("PATCH", "/server/settings", { audioDays: days });

  app.advance({ hours: days * 24 });
  await sweep(app.db, app.audioFiles, app.now());
  expect((await read()).hasAudio).toBe(true);
  app.advance({ seconds: 1 });
  await sweep(app.db, app.audioFiles, app.now());

  expect(await read()).toMatchObject({ hasAudio: false, audioDeleted: true });
  expect((await read()).transcript).toHaveLength(1);
  expect((await anna.send("GET", `${path}/audio`)).status).toBe(410);
  const again = await anna.send("POST", `${path}/reprocess`, { from: "transcript" });
  expect(await again.json()).toMatchObject({ code: "audio_deleted" });
});

test("audio that could not be deleted, or came after a deletion, is deleted later", async () => {
  const { app } = await arrangeReadyMeeting();
  const { audioDays } = await readServerSettings(app.db);
  await app.audioFiles.writeChunk("a-deleted-meeting", 1, 0, tone());
  app.advance({ hours: audioDays * 24, seconds: 1 });
  const broken = { ...app.audioFiles, deleteAll: () => Promise.reject(new Error("Disk error")) };

  await sweep(app.db, broken, app.now());
  expect(await app.audioFiles.listMeetings()).toHaveLength(2);
  await sweep(app.db, app.audioFiles, app.now());
  expect(await app.audioFiles.listMeetings()).toEqual([]);
});

test("the notes follow what their owner asks for", async () => {
  const app = await createTestApp();
  const anna = await app.signUp("Anna");
  await anna.ok("PUT", "/me/note-preferences", {
    ...{ glossary: "Projekt Aurora", noteInstructions: "Piš stručně." },
  });
  const take = await startRecording(anna);
  await anna.ok("PUT", uploadPath(take, 0), tone());
  await finishRecording(anna, take);
  const asked: string[] = [];

  await processUntil(app, take.meetingId, "ready", {
    stt,
    llm: {
      completeJson(model, instructions, input, signal) {
        asked.push(instructions);
        return llm.completeJson(model, instructions, input, signal);
      },
    },
  });

  expect(asked).toEqual([expect.stringMatching(/Projekt Aurora[^]*Piš stručně\./u)]);
});

test("late audio during the summary leads to a new summary, not to a lost sentence", async () => {
  const app = await createTestApp();
  const anna = await app.signUp("Anna");
  const take = await startRecording(anna);
  await anna.ok("PUT", uploadPath(take, 0), tone());
  await finishRecording(anna, take);
  const inputs: string[] = [];

  await processUntil(app, take.meetingId, "ready", {
    stt,
    llm: {
      async completeJson(_model, _instructions, input) {
        inputs.push(input);
        if (inputs.length === 1) {
          await anna.ok("PUT", uploadPath(take, 1, 60_000), tone());
          await finishRecording(anna, take);
          // The answer comes only when the new transcript already waits for its own summary.
          await vi.waitUntil(
            async () =>
              (await anna.ok<Meeting>("GET", `/meetings/${take.meetingId}`)).status ===
              "summarizing",
            5000,
          );
          return { ...REPLY, overview: "Zastaralé." };
        }
        return REPLY;
      },
    },
  });

  expect(inputs.map((input) => input.match(/^\[\d+\]/gmu)?.length)).toEqual([1, 2]);
  expect(await anna.ok("GET", `/meetings/${take.meetingId}`)).toMatchObject({
    summary: { overview: REPLY.overview },
  });
});
