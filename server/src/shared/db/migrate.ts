import { promises as fs } from "node:fs";
import path from "node:path";

import { sql, type Kysely } from "kysely";
import { FileMigrationProvider, Migrator } from "kysely/migration";

import { logger } from "#/shared/logger.ts";

import type { Database } from "#/shared/db/schema.ts";

const log = logger.child({ module: "migrate" });

const MIGRATIONS_FOLDER = path.join(import.meta.dirname, "migrations");

/**
 * Applies all pending migrations. Throws, and applies nothing further, when one fails.
 *
 * Foreign keys are off while migrations run. SQLite changes a constraint only by rebuilding
 * the table (create a new one, copy, drop the old, rename), and with foreign keys on, dropping
 * the old table would cascade into the rows that reference it. Kysely runs SQLite migrations
 * outside a transaction, so a migration that rebuilds a table opens its own.
 */
export async function migrateToLatest(db: Kysely<Database>): Promise<void> {
  const migrator = new Migrator({
    db,
    provider: new FileMigrationProvider({ fs, path, migrationFolder: MIGRATIONS_FOLDER }),
  });

  await sql`pragma foreign_keys = off`.execute(db);
  try {
    const { error, results = [] } = await migrator.migrateToLatest();

    for (const result of results) {
      if (result.status === "Success") log.info({ migration: result.migrationName }, "Applied");
      else log.error({ migration: result.migrationName, status: result.status }, "Not applied");
    }
    if (error != null) throw new Error("Database migration failed", { cause: error });

    const { rows: violations } = await sql`pragma foreign_key_check`.execute(db);
    if (violations.length > 0) {
      log.error({ violations }, "Foreign keys broken after migrating");
      throw new Error(`Migrations left ${violations.length} broken foreign key(s)`);
    }
  } finally {
    await sql`pragma foreign_keys = on`.execute(db);
  }
}
