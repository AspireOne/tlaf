import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { onTestFinished } from "vitest";

import { createApp } from "#/app.ts";
import { createAudioFiles } from "#/features/meetings/audio-files.ts";

import { createFakeGoogle } from "./fake-google.ts";
import { createTestDatabase } from "./test-database.ts";

import type { GoogleIdentity } from "#/features/accounts/google-client.ts";

export const PUBLIC_URL = "http://tlaf.test";
export const OPERATOR = { name: "Firma s.r.o.", email: "soukromi@example.com" };

/** The whole API on an empty database and a clock the test moves. Cleans up after the test. */
export async function createTestApp({
  allowedDomain = null,
  reviewerToken = null,
  publicUrl = PUBLIC_URL,
}: {
  allowedDomain?: string | null;
  reviewerToken?: string | null;
  publicUrl?: string;
} = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), "tlaf-test-"));
  const db = await createTestDatabase();
  onTestFinished(async () => {
    await db.destroy();
    await rm(dataDir, { recursive: true, force: true });
  });
  let instant = Temporal.Instant.from("2026-11-02T09:00:00Z");
  const now = () => instant;
  const audioFiles = createAudioFiles(dataDir);
  const google = createFakeGoogle();
  /** What apps say about themselves, by address. */
  const appDocuments = new Map<string, object | (() => Promise<object>)>();
  const disk = { freeBytes: 80e9, totalBytes: 100e9 };
  const app = createApp({
    ...{ db, audioFiles, dataDir, now },
    publicUrl,
    webDistDir: null,
    google,
    fetchClientMetadata: async ({ href }) => {
      const document = appDocuments.get(href);
      if (document == null) throw new Error(`Nothing is at ${href}`);
      return JSON.stringify(typeof document === "function" ? await document() : document);
    },
    allowedDomain,
    reviewerToken,
    readDiskSpace: () => Promise.resolve(disk),
    operator: OPERATOR,
    serviceChecks: {
      isSpeechWorkerReady: () => Promise.resolve(true),
      checkLanguageModel: () => Promise.resolve({ isReady: false, balance: null }),
    },
  });

  /** Somebody's browser: sends JSON and keeps the session cookie. */
  function createClient() {
    const cookies = new Map<string, string>();
    async function request(method: string, path: string, body?: object, headers = {}) {
      const isBinary = body instanceof Uint8Array;
      const response = await app.request(path, {
        method,
        headers: {
          cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
          ...(body != null && {
            "content-type": isBinary ? "application/octet-stream" : "application/json",
          }),
          ...headers,
        },
        ...(body != null && { body: isBinary ? new Uint8Array(body) : JSON.stringify(body) }),
      });
      for (const setCookie of response.headers.getSetCookie()) {
        const [, name = "", value = ""] = /^(.*?)=(.*?)(?:;|$)/u.exec(setCookie) ?? [];
        if (value === "") cookies.delete(name);
        else cookies.set(name, value);
      }
      return response;
    }
    const send = (method: string, path: string, body?: object, headers = {}) =>
      request(method, `/api${path}`, body, headers);
    return {
      /** For what is outside `/api`. */
      request,
      send,
      cookies,
      /** Leaves for Google. Returns what comes back with the answer. */
      async leave(next: string): Promise<string> {
        const left = await send(
          "GET",
          `/session/google?${new URLSearchParams({ next }).toString()}`,
        );
        return new URL(left.headers.get("location") ?? "").searchParams.get("state") ?? "";
      },
      async comeBack(state: string, person: Partial<GoogleIdentity> & { email: string }) {
        const query = new URLSearchParams({ state, code: google.codeFor(person) });
        const back = await send("GET", `/session/google/callback?${query.toString()}`);
        return new URL(back.headers.get("location") ?? "");
      },
      /** Goes through Google as `person`. Returns the address of the page it ends at. */
      async signIn(person: Partial<GoogleIdentity> & { email: string }, next = "/") {
        return this.comeBack(await this.leave(next), person);
      },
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
    appDocuments,
    /** How full the disk is. A test changes it. */
    disk,
    now,
    advance: (duration: Temporal.DurationLike) => void (instant = instant.add(duration)),
    createClient,
    /** A client signed in to an account of its own. */
    signUp: async (name: string, { isAdmin = false } = {}) => {
      const client = createClient();
      const email = `${name.toLowerCase()}@example.com`;
      await db
        .insertInto("user")
        .values({
          googleId: email,
          email,
          name,
          isAdmin: isAdmin ? 1 : 0,
          createdAt: now().toString(),
        })
        .execute();
      await client.signIn({ email, name });
      return client;
    },
  };
}

/** The last part of a link's path: a shared meeting's token. */
export const tokenOf = (url: string): string => url.slice(url.lastIndexOf("/") + 1);

export type TestApp = Awaited<ReturnType<typeof createTestApp>>;
export type TestClient = ReturnType<TestApp["createClient"]>;
