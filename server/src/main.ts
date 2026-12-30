import { join } from "node:path";

import { serve } from "@hono/node-server";

import { createApp } from "#/app.ts";
import { hasUsers } from "#/features/accounts/accounts-store.ts";
import { createGoogleClient } from "#/features/accounts/google-client.ts";
import { createServiceChecks } from "#/features/administration/service-checks.ts";
import { fetchClientMetadata } from "#/features/connected-apps/oauth/client-metadata-http.ts";
import { createAudioFiles } from "#/features/meetings/audio-files.ts";
import { startJobRunner } from "#/features/meetings/processing/job-runner.ts";
import { createLlmClient } from "#/features/meetings/processing/llm-client.ts";
import { createMixHandler } from "#/features/meetings/processing/mix-meeting.ts";
import { createSttClient, warmUp } from "#/features/meetings/processing/stt-client.ts";
import { createSummarizeHandler } from "#/features/meetings/processing/summarize-meeting.ts";
import { createTranscribeHandler } from "#/features/meetings/processing/transcribe-meeting.ts";
import { startSweeper } from "#/features/meetings/sweeper.ts";
import { loadConfig } from "#/shared/config.ts";
import { startBackups } from "#/shared/db/backup.ts";
import { createDatabase } from "#/shared/db/database.ts";
import { migrateToLatest } from "#/shared/db/migrate.ts";
import { readServerSettings } from "#/shared/db/server-settings.ts";
import { createDiskSpaceReader } from "#/shared/disk-space.ts";
import { logger } from "#/shared/logger.ts";

const log = logger.child({ module: "main" });

const config = loadConfig();
const now = () => Temporal.Now.instant();
const db = createDatabase(join(config.dataDir, "tlaf.sqlite"));
await migrateToLatest(db);
const audioFiles = createAudioFiles(config.dataDir);

if (!(await hasUsers(db))) {
  log.warn(
    { url: config.publicUrl },
    "There are no accounts yet. The first person to sign in becomes the administrator",
  );
}

const stt = createSttClient(config.sttUrl);
void warmUp(stt, (await readServerSettings(db)).transcriptionModel);

const jobRunner = await startJobRunner({
  db,
  now,
  handlers: {
    transcribe: createTranscribeHandler({ db, audioFiles, now, stt }),
    mix: createMixHandler(db, audioFiles),
    summarize: createSummarizeHandler(db, createLlmClient(config.deepseekApiKey), now),
  },
  // The speech worker takes one request at a time.
  concurrency: { transcribe: 1, mix: 1, summarize: 3 },
});
const sweeper = startSweeper(db, audioFiles, now);
const backups = startBackups(db, config.dataDir, now);

const { publicUrl, webDistDir, dataDir, allowedDomain, reviewerToken, operator } = config;
if (operator == null) {
  log.warn("The privacy policy names no operator. Set OPERATOR_NAME and OPERATOR_EMAIL");
}
if (reviewerToken != null) {
  log.warn("The reviewer's link is on. Unset REVIEWER_TOKEN when no store reviews the extension");
}
const serviceChecks = createServiceChecks(config.sttUrl, config.deepseekApiKey);
const server = serve(
  {
    fetch: createApp({
      ...{ db, audioFiles, dataDir, serviceChecks, publicUrl, webDistDir, now },
      readDiskSpace: createDiskSpaceReader(dataDir),
      google: createGoogleClient(config),
      fetchClientMetadata,
      allowedDomain,
      reviewerToken,
      operator,
    }).fetch,
    hostname: config.host ?? undefined,
    port: config.port,
  },
  (info) => log.info({ host: info.address, port: info.port, publicUrl }, "Server listening"),
);

function shutdown(signal: NodeJS.Signals) {
  log.info({ signal }, "Shutting down");
  void (async () => {
    sweeper.stop();
    backups.stop();
    // Together: a slow download must not keep the jobs from being released before we are killed.
    await Promise.all([new Promise((resolve) => server.close(resolve)), jobRunner.stop()]);
    await db.destroy();
    process.exit(0);
  })();
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
