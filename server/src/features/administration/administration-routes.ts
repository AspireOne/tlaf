import { statfs } from "node:fs/promises";

import { createRoute, z } from "@hono/zod-openapi";
import { settings } from "@tlaf/settings";

import { latestBackup } from "#/shared/db/backup.ts";
import { readServerSettings } from "#/shared/db/server-settings.ts";
import {
  errorResponses,
  jsonBody,
  jsonResponse,
  noContent,
} from "#/shared/http/openapi-helpers.ts";
import { createRouter } from "#/shared/http/router.ts";
import { logger } from "#/shared/logger.ts";

import type { Sessions } from "#/shared/auth/sessions.ts";
import type { Database } from "#/shared/db/schema.ts";
import type { ServiceChecks } from "./service-checks.ts";
import type { Kysely } from "kysely";

const log = logger.child({ module: "administration" });

const ServerSettingsSchema = z
  .object({
    audioDays: z.int().min(1).max(3650),
    /** Writes the notes from now on. Finished ones stay as they are. */
    notesModel: z.enum(settings.summary.models.map(({ id }) => id)),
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

const getServerSettingsRoute = createRoute({
  method: "get",
  path: "/server/settings",
  operationId: "getServerSettings",
  summary: "Administrators only, like everything about the server.",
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
  sessions,
  serviceChecks,
}: {
  db: Kysely<Database>;
  dataDir: string;
  sessions: Sessions;
  serviceChecks: ServiceChecks;
}) {
  return createRouter()
    .openapi(getServerSettingsRoute, async (c) => {
      await sessions.requireAdmin(c);
      const { audioDays, notesModel } = await readServerSettings(db);
      return c.json({ audioDays, notesModel: notesModel.id }, 200);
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
        statfs(dataDir),
        latestBackup(dataDir),
      ]);
      const status = {
        speechWorkerReady,
        languageModelReady: languageModel.isReady,
        languageModelBalance: languageModel.balance,
        freeDiskBytes: disk.bavail * disk.bsize,
        totalDiskBytes: disk.blocks * disk.bsize,
        lastBackup,
      };
      return c.json(status, 200);
    });
}
