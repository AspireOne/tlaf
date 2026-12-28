import { settings } from "@tlaf/settings";
import { expect, test } from "vitest";

import { createTestApp, OPERATOR } from "#/test/test-app.ts";

const notesModel = settings.summary.models[0].id;
const transcriptionModel = settings.transcription.models[0].id;

test("only administrators see how the server is doing and change its settings", async () => {
  const { signUp } = await createTestApp();
  const member = await signUp("Boris");

  for (const [method, path, body] of [
    ["GET", "/server/status"],
    ["PATCH", "/server/settings", { audioDays: 1 }],
  ] as const) {
    expect((await member.send(method, path, body)).status).toBe(403);
  }

  const admin = await signUp("Anna", { isAdmin: true });
  expect(await admin.ok("GET", "/server/settings")).toEqual({
    ...{ audioDays: 365, notesModel, transcriptionModel },
  });
  expect(await admin.ok("GET", "/server/status")).toMatchObject({
    ...{ speechWorkerReady: true, languageModelReady: false, lastBackup: null },
  });
  for (const wrong of [{ audioDays: 0 }, { notesModel: "unknown" }, {}]) {
    expect((await admin.send("PATCH", "/server/settings", wrong)).status).toBe(400);
  }
  // What somebody else has set meanwhile stays.
  await admin.ok("PATCH", "/server/settings", { audioDays: 30 });
  await admin.ok("PATCH", "/server/settings", { notesModel });
  expect(await admin.ok("GET", "/server/settings")).toEqual({
    ...{ audioDays: 30, notesModel, transcriptionModel },
  });
});

test("anybody can read who runs the server and how long it keeps audio", async () => {
  const { signUp, createClient } = await createTestApp();
  const admin = await signUp("Anna", { isAdmin: true });
  await admin.ok("PATCH", "/server/settings", { audioDays: 30 });

  expect(await createClient().ok("GET", "/privacy")).toEqual({ operator: OPERATOR, audioDays: 30 });
});

test("a model taken off the list is replaced by the first one", async () => {
  const { signUp, db } = await createTestApp();
  const admin = await signUp("Anna", { isAdmin: true });
  await db
    .updateTable("serverSettings")
    .set({ notesModel: "retired", transcriptionModel: "retired" })
    .execute();

  expect(await admin.ok("GET", "/server/settings")).toMatchObject({
    ...{ notesModel, transcriptionModel },
  });
});
