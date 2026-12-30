// Writes the OpenAPI contract to server/openapi.json. The web app and the extension generate
// their API types from it.
import { writeFileSync } from "node:fs";

import { createApp, OPENAPI_CONFIG } from "#/app.ts";
import { createGoogleClient } from "#/features/accounts/google-client.ts";
import { createServiceChecks } from "#/features/administration/service-checks.ts";
import { fetchClientMetadata } from "#/features/connected-apps/oauth/client-metadata-http.ts";
import { createAudioFiles } from "#/features/meetings/audio-files.ts";
import { createDatabase, IN_MEMORY_DATABASE } from "#/shared/db/database.ts";
import { createDiskSpaceReader } from "#/shared/disk-space.ts";

const OUTPUT_PATH = new URL("../openapi.json", import.meta.url);

// Building the contract runs no handler, so an empty in-memory database is enough.
const db = createDatabase(IN_MEMORY_DATABASE);
const document = createApp({
  db,
  audioFiles: createAudioFiles("/nonexistent"),
  dataDir: "/nonexistent",
  readDiskSpace: createDiskSpaceReader("/nonexistent"),
  serviceChecks: createServiceChecks("http://localhost", ""),
  publicUrl: "http://localhost",
  google: createGoogleClient({
    publicUrl: "http://localhost",
    googleClientId: "",
    googleClientSecret: "",
  }),
  fetchClientMetadata,
  allowedDomain: null,
  reviewerToken: null,
  operator: null,
  webDistDir: null,
  now: () => Temporal.Instant.from("2000-01-01T00:00:00Z"),
}).getOpenAPI31Document(OPENAPI_CONFIG);
await db.destroy();

writeFileSync(OUTPUT_PATH, `${JSON.stringify(document, null, 2)}\n`);
process.stdout.write(`OpenAPI contract written to ${OUTPUT_PATH.pathname}\n`);
