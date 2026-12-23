import { sql } from "kysely";
import { expect, onTestFinished, test } from "vitest";

import { createDatabase, IN_MEMORY_DATABASE } from "./database.ts";
import { migrateToLatest } from "./migrate.ts";

test("an update that fails halfway changes nothing, and works the next time", async () => {
  const db = createDatabase(IN_MEMORY_DATABASE);
  onTestFinished(() => db.destroy());
  // Gets in the way of the last migration, after others have made their changes.
  await sql`create table server_settings (id integer)`.execute(db);
  await expect(migrateToLatest(db)).rejects.toThrow("Database migration failed");
  expect((await db.introspection.getTables()).map(({ name }) => name)).toEqual(["server_settings"]);

  await sql`drop table server_settings`.execute(db);
  await migrateToLatest(db);

  expect(await db.selectFrom("serverSettings").selectAll().execute()).toHaveLength(1);
});
