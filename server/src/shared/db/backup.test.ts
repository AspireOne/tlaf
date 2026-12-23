import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { settings } from "@tlaf/settings";
import { expect, onTestFinished, test } from "vitest";

import { createTestDatabase } from "#/test/test-database.ts";

import { backUpDaily } from "./backup.ts";
import { createDatabase } from "./database.ts";

test("keeps one usable copy a day, and only the latest ones", async () => {
  const directory = await mkdtemp(join(tmpdir(), "tlaf-backup-"));
  const db = await createTestDatabase();
  onTestFinished(async () => {
    await db.destroy();
    await rm(directory, { recursive: true });
  });
  const start = Temporal.Instant.from("2026-11-02T01:00:00Z");
  const { keep } = settings.backup;

  for (let day = 0; day <= keep; day++) {
    const now = start.add({ hours: day * 24 });
    if (day === keep) {
      const user = { email: "anna@example.com", name: "Anna", passwordHash: "x", isAdmin: 1 };
      await db
        .insertInto("user")
        .values({ ...user, createdAt: "" })
        .execute();
    }
    await backUpDaily(db, directory, now);
    await backUpDaily(db, directory, now.add({ hours: 1 }));
  }

  const files = (await readdir(directory)).toSorted();
  expect(files).toHaveLength(keep);
  expect(files).not.toContain("tlaf-2026-11-02.sqlite");
  const copy = createDatabase(join(directory, files.at(-1) ?? ""));
  expect(await copy.selectFrom("user").select("name").execute()).toEqual([{ name: "Anna" }]);
  await copy.destroy();
});
