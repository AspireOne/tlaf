import { existsSync } from "node:fs";
import { mkdir, readdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";

import { settings } from "@tlaf/settings";
import { sql, type Kysely } from "kysely";

import { logger } from "#/shared/logger.ts";

import type { Database } from "#/shared/db/schema.ts";
import type { Clock } from "#/shared/time.ts";

const log = logger.child({ module: "backup" });

const directoryIn = (dataDir: string) => join(dataDir, "backups");

const NAME = /^tlaf-(\d{4}-\d{2}-\d{2})\.sqlite$/u;

/**
 * Copies the database once a day and keeps the latest few copies.
 *
 * @internal Exported for its test.
 */
export async function backUpDaily(
  db: Kysely<Database>,
  dataDir: string,
  now: Temporal.Instant,
): Promise<void> {
  const directory = directoryIn(dataDir);
  await mkdir(directory, { recursive: true });
  const name = `tlaf-${now.toString().slice(0, 10)}.sqlite`;
  if (!existsSync(join(directory, name))) await copyDatabase(db, join(directory, name));

  const copies = (await readdir(directory)).filter((file) => NAME.test(file)).toSorted();
  for (const file of copies.slice(0, -settings.backup.keep)) {
    await rm(join(directory, file)).catch((error: unknown) =>
      log.error({ err: error, file }, "An old backup could not be deleted"),
    );
  }
}

/** SQLite makes the copy itself, so it is whole even while the app writes. */
async function copyDatabase(db: Kysely<Database>, path: string): Promise<void> {
  // Left behind when the server stopped in the middle. SQLite refuses to overwrite it.
  await rm(`${path}.part`, { force: true });
  await sql`vacuum into ${`${path}.part`}`.execute(db);
  await rename(`${path}.part`, path);
  log.info({ path }, "Database backed up");
}

/** The date of the newest copy, or null before the first one. */
export async function latestBackup(dataDir: string): Promise<string | null> {
  const directory = directoryIn(dataDir);
  if (!existsSync(directory)) return null;
  const dates = (await readdir(directory)).map((file) => NAME.exec(file)?.[1] ?? "");
  return dates.toSorted().at(-1) || null;
}

const CHECK_MS = 60 * 60 * 1000;

export function startBackups(db: Kysely<Database>, dataDir: string, now: Clock) {
  const run = () =>
    backUpDaily(db, dataDir, now()).catch((error: unknown) => {
      log.error({ err: error }, "Backup failed; trying again in an hour");
    });
  void run();
  const timer = setInterval(() => void run(), CHECK_MS);
  return { stop: () => clearInterval(timer) };
}
