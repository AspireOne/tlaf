import { mkdir, readdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";

import { settings } from "@tlaf/settings";
import { sql, type Kysely } from "kysely";

import { logger } from "#/shared/logger.ts";

import type { Database } from "#/shared/db/schema.ts";
import type { Clock } from "#/shared/time.ts";

const log = logger.child({ module: "backup" });

const NAME = /^tlaf-\d{4}-\d{2}-\d{2}\.sqlite$/u;

/**
 * Copies the database into `directory` once a day and keeps the latest few copies. SQLite makes
 * the copy itself, so it is whole even while the app writes.
 *
 * @internal Exported for its test.
 */
export async function backUpDaily(
  db: Kysely<Database>,
  directory: string,
  now: Temporal.Instant,
): Promise<void> {
  await mkdir(directory, { recursive: true });
  const name = `tlaf-${now.toString().slice(0, 10)}.sqlite`;
  const existing = (await readdir(directory)).filter((file) => NAME.test(file));
  if (existing.includes(name)) return;

  const path = join(directory, name);
  // Left behind when the server stopped in the middle. SQLite refuses to overwrite it.
  await rm(`${path}.part`, { force: true });
  await sql`vacuum into ${`${path}.part`}`.execute(db);
  await rename(`${path}.part`, path);
  log.info({ path }, "Database backed up");

  const outdated = [...existing, name].toSorted().slice(0, -settings.backup.keep);
  for (const file of outdated) await rm(join(directory, file));
}

const CHECK_MS = 60 * 60 * 1000;

export function startBackups(db: Kysely<Database>, directory: string, now: Clock) {
  const run = () =>
    backUpDaily(db, directory, now()).catch((error: unknown) => {
      log.error({ err: error }, "Backup failed; trying again in an hour");
    });
  void run();
  const timer = setInterval(() => void run(), CHECK_MS);
  return { stop: () => clearInterval(timer) };
}
