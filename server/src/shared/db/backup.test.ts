import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { settings } from "@tlaf/settings";
import { expect, onTestFinished, test } from "vitest";

import { createTestDatabase } from "#/test/test-database.ts";

import { backUpDaily, latestBackup } from "./backup.ts";
import { createDatabase } from "./database.ts";

test("keeps one usable copy a day, and only the latest ones", async () => {
  const dataDir = await mkdtemp(join(tmpdir(), "tlaf-backup-"));
  const db = await createTestDatabase();
  onTestFinished(async () => {
    await db.destroy();
    await rm(dataDir, { recursive: true });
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
    await backUpDaily(db, dataDir, now);
    await backUpDaily(db, dataDir, now.add({ hours: 1 }));
  }

  const directory = join(dataDir, "backups");
  const files = (await readdir(directory)).toSorted();
  expect(files).toHaveLength(keep);
  expect(files).not.toContain("tlaf-2026-11-02.sqlite");
  const copy = createDatabase(join(directory, files.at(-1) ?? ""));
  expect(await copy.selectFrom("user").select("name").execute()).toEqual([{ name: "Anna" }]);
  await copy.destroy();
  expect(await latestBackup(dataDir)).toBe("2026-11-09");
});
