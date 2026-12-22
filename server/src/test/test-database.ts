import { createDatabase, IN_MEMORY_DATABASE } from "#/shared/db/database.ts";
import { migrateToLatest } from "#/shared/db/migrate.ts";

import type { Database } from "#/shared/db/schema.ts";
import type { Kysely } from "kysely";

/** A fresh, fully migrated in-memory database. Destroy it after the test. */
export async function createTestDatabase(): Promise<Kysely<Database>> {
  const db = createDatabase(IN_MEMORY_DATABASE);
  await migrateToLatest(db);
  return db;
}
