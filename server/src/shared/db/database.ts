import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

import SqliteDatabase from "better-sqlite3";
import { CamelCasePlugin, Kysely, SqliteAdapter, SqliteDialect } from "kysely";

import { logger } from "#/shared/logger.ts";

import type { Database } from "#/shared/db/schema.ts";

const log = logger.child({ module: "database" });

export const IN_MEMORY_DATABASE = ":memory:";

/**
 * Makes migrations run in one transaction. SQLite can do that; Kysely holds back because foreign
 * keys cannot be switched off inside one, which `migrateToLatest` does before.
 */
class TransactionalDialect extends SqliteDialect {
  override createAdapter() {
    return new TransactionalAdapter();
  }
}

class TransactionalAdapter extends SqliteAdapter {
  override get supportsTransactionalDdl() {
    return true;
  }
}

/** Opens the SQLite file at `path`, creating its directory when needed. */
export function createDatabase(path: string): Kysely<Database> {
  if (path !== IN_MEMORY_DATABASE) mkdirSync(dirname(path), { recursive: true });

  const sqlite = new SqliteDatabase(path);
  sqlite.pragma("journal_mode = WAL");
  // SQLite leaves foreign keys unenforced unless every connection turns them on.
  sqlite.pragma("foreign_keys = ON");
  log.info({ path }, "Database opened");

  return new Kysely<Database>({
    dialect: new TransactionalDialect({ database: sqlite }),
    // camelCase in TypeScript, snake_case in SQLite. Raw `sql` fragments bypass it.
    plugins: [new CamelCasePlugin()],
  });
}
