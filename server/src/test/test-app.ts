import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { onTestFinished } from "vitest";

import { createApp } from "#/app.ts";
import { createInvitation } from "#/features/accounts/accounts-store.ts";
import { createAudioFiles } from "#/features/meetings/audio-files.ts";

import { createTestDatabase } from "./test-database.ts";

const PUBLIC_URL = "http://tlaf.test";
export const PASSWORD = "correct horse battery";

/** The whole API on an empty database and a clock the test moves. Cleans up after the test. */
export async function createTestApp() {
  const dataDir = await mkdtemp(join(tmpdir(), "tlaf-test-"));
  const db = await createTestDatabase();
  onTestFinished(async () => {
    await db.destroy();
    await rm(dataDir, { recursive: true, force: true });
  });
  let instant = Temporal.Instant.from("2026-11-02T09:00:00Z");
  const now = () => instant;
  const audioFiles = createAudioFiles(dataDir);
  const app = createApp({
    ...{ db, audioFiles, dataDir, now },
    publicUrl: PUBLIC_URL,
    webDistDir: null,
    serviceChecks: {
      isSpeechWorkerReady: () => Promise.resolve(true),
      checkLanguageModel: () => Promise.resolve({ isReady: false, balance: null }),
    },
  });

  /** Somebody's browser: sends JSON and keeps the session cookie. */
  function createClient() {
    let cookie = "";
    async function send(method: string, path: string, body?: object, headers = {}) {
      const isBinary = body instanceof Uint8Array;
      const response = await app.request(`/api${path}`, {
        method,
        headers: {
          cookie,
          ...(body != null && {
            "content-type": isBinary ? "application/octet-stream" : "application/json",
          }),
          ...headers,
        },
        ...(body != null && { body: isBinary ? new Uint8Array(body) : JSON.stringify(body) }),
      });
      const setCookie = response.headers.get("set-cookie");
      if (setCookie != null) cookie = setCookie.split(";")[0] ?? "";
      return response;
    }
    return {
      send,
      /** Sends a request that must succeed and returns its JSON. */
      async ok<T = unknown>(method: string, path: string, body?: object): Promise<T> {
        const response = await send(method, path, body);
        const text = await response.text();
        if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text}`);
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- The test names the shape.
        return (text === "" ? null : JSON.parse(text)) as T;
      },
    };
  }

  return {
    app,
    db,
    audioFiles,
    now,
    advance: (duration: Temporal.DurationLike) => void (instant = instant.add(duration)),
    createClient,
    /** A client signed in to an account of its own. */
    signUp: async (name: string, { isAdmin = false } = {}) => {
      const { token } = await createInvitation(db, instant, { makesAdmin: isAdmin });
      const client = createClient();
      const email = `${name.toLowerCase()}@example.com`;
      await client.ok("POST", `/invitations/${token}/accept`, { name, email, password: PASSWORD });
      return client;
    },
  };
}

/** The last part of a link's path: an invitation's or a shared meeting's token. */
export const tokenOf = (url: string): string => url.slice(url.lastIndexOf("/") + 1);

export type TestApp = Awaited<ReturnType<typeof createTestApp>>;
export type TestClient = ReturnType<TestApp["createClient"]>;
