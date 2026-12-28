import { settings } from "@tlaf/settings";
import { expect, test } from "vitest";

import { createTestApp } from "#/test/test-app.ts";

const notesModel = settings.summary.models[0].id;

test("only administrators see and change the server", async () => {
  const { signUp } = await createTestApp();
  const member = await signUp("Boris");

  for (const [method, path, body] of [
    ["GET", "/server/status"],
    ["GET", "/server/settings"],
    ["PUT", "/server/settings", { audioDays: 1, notesModel }],
  ] as const) {
    expect((await member.send(method, path, body)).status).toBe(403);
  }

  const admin = await signUp("Anna", { isAdmin: true });
  expect(await admin.ok("GET", "/server/settings")).toEqual({ audioDays: 365, notesModel });
  expect(await admin.ok("GET", "/server/status")).toMatchObject({
    ...{ speechWorkerReady: true, languageModelReady: false, lastBackup: null },
  });
  for (const wrong of [
    { audioDays: 0, notesModel },
    { audioDays: 30, notesModel: "unknown" },
  ]) {
    expect((await admin.send("PUT", "/server/settings", wrong)).status).toBe(400);
  }
});

test("a model taken off the list is replaced by the first one", async () => {
  const { signUp, db } = await createTestApp();
  const admin = await signUp("Anna", { isAdmin: true });
  await db.updateTable("serverSettings").set({ notesModel: "retired" }).execute();

  expect(await admin.ok("GET", "/server/settings")).toMatchObject({ notesModel });
});
