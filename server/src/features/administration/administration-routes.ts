import { createRoute, z } from "@hono/zod-openapi";
import { settings } from "@tlaf/settings";

import { latestBackup } from "#/shared/db/backup.ts";
import { readServerSettings } from "#/shared/db/server-settings.ts";
import {
  errorResponses,
  jsonBody,
  jsonResponse,
  noContent,
  nullable,
} from "#/shared/http/openapi-helpers.ts";
import { createRouter } from "#/shared/http/router.ts";
import { logger } from "#/shared/logger.ts";

import type { Sessions } from "#/shared/auth/sessions.ts";
import type { Operator } from "#/shared/config.ts";
import type { Database } from "#/shared/db/schema.ts";
import type { ReadDiskSpace } from "#/shared/disk-space.ts";
import type { ServiceChecks } from "./service-checks.ts";
import type { Kysely } from "kysely";

const log = logger.child({ module: "administration" });

const ServerSettingsSchema = z
  .object({
    audioDays: z.int().min(1).max(3650),
    /** Writes the notes from now on. Finished ones stay as they are. */
    notesModel: z.enum(settings.summary.models.map(({ id }) => id)),
    /** Transcribes new meetings. The others keep the one they have. */
    transcriptionModel: z.enum(settings.transcription.models.map(({ id }) => id)),
  })
  .openapi("ServerSettings");

const ServerStatusSchema = z
  .object({
    speechWorkerReady: z.boolean(),
    languageModelReady: z.boolean(),
    /** What is left to spend at DeepSeek. */
    languageModelBalance: z.string().nullable(),
    freeDiskBytes: z.int(),
    totalDiskBytes: z.int(),
    /** The date of the newest copy of the database. */
    lastBackup: z.iso.date().nullable(),
  })
  .openapi("ServerStatus");

const PrivacyFactsSchema = z
  .object({
    /** Who answers for the data. Null while the server's environment does not say. */
    operator: nullable(z.object({ name: z.string(), email: z.string() }).openapi("Operator")),
    audioDays: z.int(),
  })
  .openapi("PrivacyFacts");

const getPrivacyFactsRoute = createRoute({
  method: "get",
  path: "/privacy",
  operationId: "getPrivacyFacts",
  summary: "What the privacy policy says about this server. For anybody, so it needs no account.",
  responses: { 200: jsonResponse(PrivacyFactsSchema, "The facts."), ...errorResponses },
});

const getServerSettingsRoute = createRoute({
  method: "get",
  path: "/server/settings",
  operationId: "getServerSettings",
  summary: "For everybody with an account. Only administrators change them.",
  responses: { 200: jsonResponse(ServerSettingsSchema, "The settings."), ...errorResponses },
});

const changeServerSettingsRoute = createRoute({
  method: "patch",
  path: "/server/settings",
  operationId: "changeServerSettings",
  summary: "Changes the settings it is sent and leaves the others.",
  request: {
    body: jsonBody(
      ServerSettingsSchema.partial().refine(
        (changed) => Object.keys(changed).length > 0,
        "Nothing to change",
      ),
    ),
  },
  responses: { 204: noContent, ...errorResponses },
});

const getServerStatusRoute = createRoute({
  method: "get",
  path: "/server/status",
  operationId: "getServerStatus",
  responses: {
    200: jsonResponse(ServerStatusSchema, "Whether the server has all it needs."),
    ...errorResponses,
  },
});

export function createAdministrationRoutes({
  db,
  dataDir,
  readDiskSpace,
  sessions,
  serviceChecks,
  operator,
}: {
  db: Kysely<Database>;
  dataDir: string;
  readDiskSpace: ReadDiskSpace;
  sessions: Sessions;
  serviceChecks: ServiceChecks;
  operator: Operator | null;
}) {
  return createRouter()
    .openapi(getPrivacyFactsRoute, async (c) => {
      const { audioDays } = await readServerSettings(db);
      return c.json({ operator, audioDays }, 200);
    })
    .openapi(getServerSettingsRoute, async (c) => {
      await sessions.requireUser(c);
      const { audioDays, notesModel, transcriptionModel } = await readServerSettings(db);
      return c.json(
        { audioDays, notesModel: notesModel.id, transcriptionModel: transcriptionModel.id },
        200,
      );
    })
    .openapi(changeServerSettingsRoute, async (c) => {
      const { id } = await sessions.requireAdmin(c);
      const changed = c.req.valid("json");
      await db.updateTable("serverSettings").set(changed).execute();
      log.info({ userId: id, ...changed }, "Server settings changed");
      return c.body(null, 204);
    })
    .openapi(getServerStatusRoute, async (c) => {
      await sessions.requireAdmin(c);
      const [speechWorkerReady, languageModel, disk, lastBackup] = await Promise.all([
        serviceChecks.isSpeechWorkerReady(),
        serviceChecks.checkLanguageModel(),
        readDiskSpace(),
        latestBackup(dataDir),
      ]);
      const status = {
        speechWorkerReady,
        languageModelReady: languageModel.isReady,
        languageModelBalance: languageModel.balance,
        freeDiskBytes: disk.freeBytes,
        totalDiskBytes: disk.totalBytes,
        lastBackup,
      };
      return c.json(status, 200);
    });
}
