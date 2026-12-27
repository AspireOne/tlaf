import { expect, test } from "vitest";

import { createTestApp } from "#/test/test-app.ts";

test("only administrators see and change the server", async () => {
  const { signUp } = await createTestApp();
  const member = await signUp("Boris");

  for (const [method, path, body] of [
    ["GET", "/server/status"],
    ["GET", "/server/settings"],
    ["PUT", "/server/settings", { audioDays: 1 }],
  ] as const) {
    expect((await member.send(method, path, body)).status).toBe(403);
  }

  const admin = await signUp("Anna", { isAdmin: true });
  expect(await admin.ok("GET", "/server/settings")).toEqual({ audioDays: 365 });
  expect(await admin.ok("GET", "/server/status")).toMatchObject({
    ...{ speechWorkerReady: true, languageModelReady: false, lastBackup: null },
  });
  expect((await admin.send("PUT", "/server/settings", { audioDays: 0 })).status).toBe(400);
});
