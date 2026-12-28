import { createRoute, z } from "@hono/zod-openapi";
import { settings } from "@tlaf/settings";

import { AppError } from "#/shared/http/errors.ts";
import {
  errorResponses,
  jsonBody,
  jsonResponse,
  noContent,
} from "#/shared/http/openapi-helpers.ts";
import { createRouter, requestArray } from "#/shared/http/router.ts";
import { logger } from "#/shared/logger.ts";

import { addActivity, addAudio, finishRecording, startRecording } from "./recording-store.ts";

import type { AudioFiles } from "#/features/meetings/audio-files.ts";
import type { Sessions } from "#/shared/auth/sessions.ts";
import type { Database } from "#/shared/db/schema.ts";
import type { ReadDiskSpace } from "#/shared/disk-space.ts";
import type { Clock } from "#/shared/time.ts";
import type { Kysely } from "kysely";

const log = logger.child({ module: "recording" });

const { maxHours, minFreeDiskBytes } = settings.recording;

const Ms = z.int().nonnegative();
const MAX_POSITION_MS = maxHours * 60 * 60 * 1000;
/** How far into a take something happened. */
const Position = Ms.max(MAX_POSITION_MS);
const TakeId = z.int().positive();
const TakeParams = z.object({ takeId: z.coerce.number().pipe(TakeId) });
const DeviceId = z.string().min(1).max(200);
const MAX_NAME_LENGTH = 200;
/** Shortened, not refused: it is up to the people in the call, and the extension would hold back the
 * rest of the recording. */
const ParticipantName = z
  .string()
  .min(1)
  .overwrite((name) => name.slice(0, MAX_NAME_LENGTH));

const startRecordingRoute = createRoute({
  method: "post",
  path: "/recordings",
  operationId: "startRecording",
  summary: "Starts a take. Sending the same start again changes nothing.",
  request: {
    body: jsonBody(
      z.object({
        /** A random number that the browser made up. */
        takeId: TakeId,
        meetCode: z.string().regex(/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/u),
        /** The name Meet shows for the call, when it has one. */
        title: z.string().trim().min(1).max(200).nullable(),
        /** Null when it starts now. Otherwise it began while the server could not be reached. */
        late: z
          .object({ ageMs: Ms.nullable(), isOver: z.boolean(), userId: z.int().nullable() })
          .nullable(),
      }),
    ),
  },
  responses: {
    201: jsonResponse(
      z.object({ meetingId: z.string(), userId: z.int() }),
      "The recording has started. Send its audio and activity to the take.",
    ),
    ...errorResponses,
  },
});

const addAudioRoute = createRoute({
  method: "put",
  path: "/takes/{takeId}/audio/{seq}",
  operationId: "addAudio",
  summary: "Stores a piece of one channel's audio: 16-bit little-endian mono samples at 16 kHz.",
  request: {
    params: TakeParams.extend({ seq: z.coerce.number().int().nonnegative() }),
    query: z.object({
      channel: z.string().regex(/^[a-z0-9-]{1,40}$/u),
      startMs: z.coerce.number().int().nonnegative().max(MAX_POSITION_MS),
    }),
    body: {
      content: {
        "application/octet-stream": {
          schema: z.any().openapi({ type: "string", format: "binary" }),
        },
      },
      required: true,
    },
  },
  responses: { 204: noContent, ...errorResponses },
});

const addActivityRoute = createRoute({
  method: "post",
  path: "/takes/{takeId}/activity",
  operationId: "addActivity",
  request: {
    params: TakeParams,
    body: jsonBody(
      z.object({
        untilMs: Position,
        participants: requestArray(z.object({ deviceId: DeviceId, name: ParticipantName })),
        speaking: requestArray(
          z.object({ deviceId: DeviceId, startMs: Position, endMs: Position }),
        ),
      }),
    ),
  },
  responses: { 204: noContent, ...errorResponses },
});

const finishRecordingRoute = createRoute({
  method: "post",
  path: "/takes/{takeId}/finish",
  operationId: "finishRecording",
  request: { params: TakeParams },
  responses: {
    200: jsonResponse(
      z.object({ discarded: z.boolean() }),
      "The recording has ended. `discarded`: it was too short to keep, and its meeting is gone.",
    ),
    ...errorResponses,
  },
});

export type RecordingDependencies = {
  db: Kysely<Database>;
  audioFiles: AudioFiles;
  readDiskSpace: ReadDiskSpace;
  sessions: Sessions;
  now: Clock;
};

/** What the browser extension calls. */
export function createRecordingRoutes({
  db,
  audioFiles,
  readDiskSpace,
  sessions,
  now,
}: RecordingDependencies) {
  return createRouter()
    .openapi(startRecordingRoute, async (c) => {
      const { id } = await sessions.requireUser(c);
      const request = c.req.valid("json");
      const { meetingId } = await startRecording(db, now(), id, request);
      const { takeId, late } = request;
      log.info({ userId: id, meetingId, takeId, late }, "Recording started");
      return c.json({ meetingId, userId: id }, 201);
    })
    .openapi(addAudioRoute, async (c) => {
      const { id } = await sessions.requireUser(c);
      const { freeBytes } = await readDiskSpace();
      if (freeBytes < minFreeDiskBytes) {
        throw new AppError("storage_full", "The server has too little disk space left");
      }
      const pcm = new Uint8Array(await c.req.arrayBuffer());
      const chunk = { ...c.req.valid("param"), ...c.req.valid("query"), pcm };
      await addAudio(db, audioFiles, now(), id, chunk);
      return c.body(null, 204);
    })
    .openapi(addActivityRoute, async (c) => {
      const { id } = await sessions.requireUser(c);
      await addActivity(db, now(), id, c.req.valid("param").takeId, c.req.valid("json"));
      return c.body(null, 204);
    })
    .openapi(finishRecordingRoute, async (c) => {
      const { id } = await sessions.requireUser(c);
      const { takeId } = c.req.valid("param");
      const result = await finishRecording(db, now(), id, takeId);
      log.info({ userId: id, takeId, ...result }, "Recording finished");
      return c.json(result, 200);
    });
}
