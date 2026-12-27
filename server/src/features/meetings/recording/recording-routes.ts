import { createRoute, z } from "@hono/zod-openapi";
import { settings } from "@tlaf/settings";
import { bodyLimit } from "hono/body-limit";

import { AppError } from "#/shared/http/errors.ts";
import {
  errorResponses,
  jsonBody,
  jsonResponse,
  noContent,
} from "#/shared/http/openapi-helpers.ts";
import { createRouter } from "#/shared/http/router.ts";
import { logger } from "#/shared/logger.ts";

import { addActivity, addAudio, finishRecording, startRecording } from "./recording-store.ts";

import type { AudioFiles } from "#/features/meetings/audio-files.ts";
import type { Sessions } from "#/shared/auth/sessions.ts";
import type { Database } from "#/shared/db/schema.ts";
import type { Clock } from "#/shared/time.ts";
import type { Kysely } from "kysely";

const log = logger.child({ module: "recording" });

const Ms = z.int().nonnegative();
const TakeId = z.int().positive();
const TakeParams = z.object({ takeId: z.coerce.number().pipe(TakeId) });
const DeviceId = z.string().min(1).max(200);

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
      startMs: z.coerce.number().int().nonnegative(),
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
        untilMs: Ms,
        participants: z.array(z.object({ deviceId: DeviceId, name: z.string().min(1).max(200) })),
        speaking: z.array(z.object({ deviceId: DeviceId, startMs: Ms, endMs: Ms })),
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
  sessions: Sessions;
  now: Clock;
};

/** What the browser extension calls. */
export function createRecordingRoutes({ db, audioFiles, sessions, now }: RecordingDependencies) {
  const router = createRouter();
  router.use(
    "/takes/*",
    bodyLimit({
      maxSize: settings.recording.maxChunkBytes,
      onError: () => {
        throw new AppError("invalid_request", "The upload is too large");
      },
    }),
  );
  return router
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
