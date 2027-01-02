import { createHash, randomBytes } from "node:crypto";

import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { expect, test } from "vitest";

import { refreshTokens } from "#/features/connected-apps/oauth/oauth-store.ts";
import { toSearchText } from "#/features/meetings/search-text.ts";
import { createTestApp, PUBLIC_URL, type TestApp, type TestClient } from "#/test/test-app.ts";

/** As https://claude.ai/oauth/claude-code-client-metadata says. */
const CLAUDE_CODE = {
  client_id: "https://claude.ai/oauth/claude-code-client-metadata",
  client_name: "Claude Code",
  redirect_uris: ["http://localhost/callback", "http://127.0.0.1/callback"],
  token_endpoint_auth_method: "none",
};
const REDIRECT_URI = "http://localhost:51234/callback";

async function arrange() {
  const app = await createTestApp();
  app.appDocuments.set(CLAUDE_CODE.client_id, CLAUDE_CODE);
  const anna = await app.signUp("Anna", { isAdmin: true });
  return { app, anna };
}

/** The app opens the browser. Returns the request's path in the API. */
async function ask(person: TestClient, query: Record<string, string> = {}) {
  const verifier = randomBytes(32).toString("base64url");
  const response = await person.request(
    "GET",
    `/oauth/authorize?${new URLSearchParams({
      response_type: "code",
      client_id: CLAUDE_CODE.client_id,
      redirect_uri: REDIRECT_URI,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      state: "the-state",
      resource: `${PUBLIC_URL}/mcp`,
      ...query,
    }).toString()}`,
  );
  const id = (response.headers.get("location") ?? "").split("/connect-app/")[1] ?? "";
  return { response, verifier, path: `/connected-apps/requests/${id}` };
}

async function allow(person: TestClient, path: string): Promise<string> {
  const { redirectUrl } = await person.ok<{ redirectUrl: string }>("POST", path, {
    isAllowed: true,
  });
  return new URL(redirectUrl).searchParams.get("code") ?? "";
}

const postToken = (app: TestApp, form: Record<string, string>) =>
  app.app.request("/oauth/token", {
    method: "POST",
    body: new URLSearchParams({ client_id: CLAUDE_CODE.client_id, ...form }),
  });

type Tokens = { access_token: string; refresh_token: string };

const exchange = (app: TestApp, code: string, verifier: string) =>
  postToken(app, {
    ...{ grant_type: "authorization_code", code, code_verifier: verifier },
    redirect_uri: REDIRECT_URI,
  });

const refresh = (app: TestApp, { refresh_token }: Tokens) =>
  postToken(app, { grant_type: "refresh_token", refresh_token });

async function connect(app: TestApp, person: TestClient): Promise<Tokens> {
  const { path, verifier } = await ask(person);
  const response = await exchange(app, await allow(person, path), verifier);
  expect(response.status).toBe(200);
  return (await response.json()) as Tokens;
}

const statusOf = async (app: TestApp, { access_token }: Tokens) =>
  (
    await app.app.request("/mcp", {
      method: "POST",
      headers: {
        authorization: `Bearer ${access_token}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    })
  ).status;

/** Calls a tool as an app does, and returns its text. */
async function callTool(
  app: TestApp,
  { access_token }: Tokens,
  name: string,
  args: Record<string, unknown> = {},
  mode: "legacy" | { pin: string } = { pin: "2026-07-28" },
) {
  const client = new Client({ name: "test", version: "1" }, { versionNegotiation: { mode } });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${PUBLIC_URL}/mcp`), {
      requestInit: { headers: { authorization: `Bearer ${access_token}` } },
      fetch: async (url, init) => app.app.request(url, init),
    }),
  );
  const { content, isError } = await client.callTool({ name, arguments: args });
  await client.close();
  const [part] = content;
  return { text: part?.type === "text" ? part.text : "", isError: isError ?? false };
}

async function addMeeting(app: TestApp, id: string, ownerName: string, startedAt: string) {
  const { id: ownerId } = await app.db
    .selectFrom("user")
    .select("id")
    .where("name", "=", ownerName)
    .executeTakeFirstOrThrow();
  await app.db
    .insertInto("meeting")
    .values({
      ...{ id, ownerId, meetCode: "abc-defg-hij", title: `Schůzka ${id}`, status: "ready" },
      ...{ startedAt, lastContactAt: startedAt, durationMs: 3_600_000 },
      ...{ shareToken: `share-${id}`, overview: "Klient chce tmavý režim." },
      topics: JSON.stringify([
        { heading: "Vzhled", points: [{ text: "Malé písmo", atMs: 65_000 }] },
      ]),
    })
    .execute();
  await app.db
    .insertInto("participant")
    .values({ meetingId: id, deviceId: "d1", name: "Jan Novák" })
    .execute();
  await app.db
    .insertInto("actionItem")
    .values({ meetingId: id, text: `Úkol z ${id}`, assignee: "Jan Novák", atMs: 65_000 })
    .execute();
}

const say = (app: TestApp, meetingId: string, atMs: number, text: string) =>
  app.db
    .insertInto("segment")
    .values({
      ...{ meetingId, channel: "a", startMs: atMs, endMs: atMs + 1000, text },
      ...{ searchText: toSearchText(text), speaker: "Jan Novák" },
    })
    .execute();

test("an app finds out by itself where to connect", async () => {
  const { app } = await arrange();

  const refused = await app.app.request("/mcp", { method: "POST" });
  expect(refused.status).toBe(401);
  const metadataUrl =
    /resource_metadata="([^"]+)"/u.exec(refused.headers.get("www-authenticate") ?? "")?.[1] ?? "";
  const resource = await (await app.app.request(metadataUrl)).json();
  expect(resource).toMatchObject({
    resource: `${PUBLIC_URL}/mcp`,
    authorization_servers: [PUBLIC_URL],
  });
  const server = await app.app.request("/.well-known/oauth-authorization-server");
  expect(await server.json()).toMatchObject({
    issuer: PUBLIC_URL,
    client_id_metadata_document_supported: true,
  });
});

test("somebody lets an app in, sees it among theirs and disconnects it", async () => {
  const { app, anna } = await arrange();
  const boris = await app.signUp("Boris");
  const { path, verifier } = await ask(anna);
  expect(await anna.ok("GET", path)).toEqual({
    ...{ name: "Claude Code", host: "claude.ai", returnsTo: null },
  });

  const { redirectUrl } = await anna.ok<{ redirectUrl: string }>("POST", path, {
    isAllowed: true,
  });
  const redirect = new URL(redirectUrl);
  expect(redirect.origin + redirect.pathname).toBe(REDIRECT_URI);
  expect(redirect.searchParams.get("state")).toBe("the-state");
  expect(redirect.searchParams.get("iss")).toBe(PUBLIC_URL);
  // The question was answered.
  expect((await anna.send("GET", path)).status).toBe(404);

  const response = await exchange(app, redirect.searchParams.get("code") ?? "", verifier);
  const tokens = (await response.json()) as Tokens;
  expect(await statusOf(app, tokens)).toBe(200);
  const [listed] = await anna.ok<{ id: number }[]>("GET", "/connected-apps");
  const listedPath = `/connected-apps/${String(listed?.id)}`;
  expect(listed).toMatchObject({
    name: "Claude Code",
    lastUsedAt: app.now().toString({ smallestUnit: "millisecond" }),
  });
  expect(await boris.ok("GET", "/connected-apps")).toEqual([]);
  expect((await boris.send("DELETE", listedPath)).status).toBe(404);

  await anna.ok("DELETE", listedPath);

  expect(await statusOf(app, tokens)).toBe(401);
  expect((await refresh(app, tokens)).status).toBe(400);
  expect(await anna.ok("GET", "/connected-apps")).toEqual([]);
});

test("an app that is turned down gets no code", async () => {
  const { anna } = await arrange();
  const { path } = await ask(anna);

  const { redirectUrl } = await anna.ok<{ redirectUrl: string }>("POST", path, {
    isAllowed: false,
  });

  const { searchParams } = new URL(redirectUrl);
  expect(searchParams.get("error")).toBe("access_denied");
  expect(searchParams.has("code")).toBe(false);
});

test("nobody can answer for somebody else's browser, or from another site", async () => {
  const { app, anna } = await arrange();
  const { path } = await ask(app.createClient());
  expect((await anna.send("POST", path, { isAllowed: true })).status).toBe(404);

  // Another site can only send a form or plain text without the browser asking us first.
  const own = await ask(anna);
  const forged = await anna.send(
    "POST",
    own.path,
    { isAllowed: true },
    { "content-type": "text/plain" },
  );
  expect(forged.status).toBe(415);
});

test.each([
  ["an address the app does not list", { redirect_uri: "https://evil.example/callback" }],
  ["another path on this computer", { redirect_uri: "http://localhost:51234/other" }],
  ["a made-up user in the address", { redirect_uri: "http://x@localhost:51234/callback" }],
  ["an app without a document", { client_id: "https://unknown.example/app.json" }],
  ["an ID that is no address", { client_id: "my-app" }],
])("refuses %s", async (_what, query) => {
  const { anna } = await arrange();
  const { path } = await ask(anna, query);

  for (const refused of [
    await anna.send("GET", path),
    await anna.send("POST", path, { isAllowed: false }),
  ]) {
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ code: "unknown_app" });
  }
});

test("a document cannot speak for another app", async () => {
  const { app, anna } = await arrange();
  const address = "https://evil.example/app.json";
  app.appDocuments.set(address, CLAUDE_CODE);

  const { path } = await ask(anna, { client_id: address });

  expect((await anna.send("GET", path)).status).toBe(400);
});

test("access to something else, or without PKCE, is not even asked about", async () => {
  const { anna } = await arrange();
  const elsewhere = await ask(anna, { resource: "https://other.example/mcp" });
  const withoutPkce = await ask(anna, { code_challenge: "" });

  expect(elsewhere.response.status).toBe(400);
  expect(withoutPkce.response.status).toBe(400);
});

test("a code needs its verifier, and a second use disconnects the app", async () => {
  const { app, anna } = await arrange();
  const { path, verifier } = await ask(anna);
  const code = await allow(anna, path);
  expect((await exchange(app, code, "x".repeat(43))).status).toBe(400);
  const tokens = (await (await exchange(app, code, verifier)).json()) as Tokens;

  // Whoever has only the code can do no harm.
  expect((await exchange(app, code, "x".repeat(43))).status).toBe(400);
  expect(await statusOf(app, tokens)).toBe(200);

  expect((await exchange(app, code, verifier)).status).toBe(400);
  expect(await statusOf(app, tokens)).toBe(401);
});

test("tokens are renewed, and an old one used again disconnects the app", async () => {
  const { app, anna } = await arrange();
  const first = await connect(app, anna);
  app.advance({ minutes: 61 });
  expect(await statusOf(app, first)).toBe(401);

  const second = (await (await refresh(app, first)).json()) as Tokens;
  expect(await statusOf(app, second)).toBe(200);
  // A second window of the same app renews at the same moment. Tokens of its own would let a thief
  // go on beside the app.
  app.advance({ seconds: 5 });
  expect(await (await refresh(app, first)).json()).toEqual(second);

  app.advance({ minutes: 5 });
  expect((await refresh(app, first)).status).toBe(400);
  expect(await statusOf(app, second)).toBe(401);
});

test("an app cannot stay connected by only renewing its tokens", async () => {
  const { app, anna } = await arrange();
  const first = await connect(app, anna);
  app.advance({ hours: 60 * 24 });
  const second = (await (await refresh(app, first)).json()) as Tokens;

  app.advance({ hours: 31 * 24 });

  expect((await refresh(app, second)).status).toBe(400);
});

test("a late app cannot win its time back with a fresh token", async () => {
  const { app, anna } = await arrange();
  const first = await connect(app, anna);
  app.advance({ minutes: 90 * 24 * 60 - 5 });
  const second = (await (await refresh(app, first)).json()) as Tokens;

  app.advance({ minutes: 10 });

  expect(await statusOf(app, second)).toBe(401);
});

test("a restart between two equal renewals does not disconnect the app", async () => {
  const { app, anna } = await arrange();
  const first = await connect(app, anna);
  const second = (await (await refresh(app, first)).json()) as Tokens;
  app.advance({ seconds: 1 });

  const nothingRemembered = new Map();
  const again = refreshTokens(app.db, app.now(), nothingRemembered, {
    refreshToken: first.refresh_token,
    clientId: CLAUDE_CODE.client_id,
  });

  await expect(again).rejects.toMatchObject({ error: "invalid_grant" });
  expect(await statusOf(app, second)).toBe(200);
});

test("tokens for another server are refused", async () => {
  const { app, anna } = await arrange();
  const { refresh_token } = await connect(app, anna);

  const response = await postToken(app, {
    ...{ grant_type: "refresh_token", refresh_token, resource: "https://other.example/mcp" },
  });

  expect(await response.json()).toMatchObject({ error: "invalid_target" });
});

test("somebody deactivated while the app is being checked lets nothing in", async () => {
  const { app, anna } = await arrange();
  const boris = await app.signUp("Boris");
  const { id } = await boris.ok<{ id: number }>("GET", "/me");
  const { path } = await ask(boris);
  const website = Promise.withResolvers<object>();
  const asked = Promise.withResolvers<true>();
  app.appDocuments.set(CLAUDE_CODE.client_id, () => {
    asked.resolve(true);
    return website.promise;
  });

  const answer = boris.send("POST", path, { isAllowed: true });
  await asked.promise;
  await anna.ok("PUT", `/users/${id}/active`, { isActive: false });
  await anna.ok("PUT", `/users/${id}/active`, { isActive: true });
  website.resolve(CLAUDE_CODE);

  expect((await answer).status).toBe(401);
  expect(await app.db.selectFrom("oauthCode").selectAll().execute()).toEqual([]);
});

test("an app nobody uses is forgotten", async () => {
  const { app, anna } = await arrange();
  const tokens = await connect(app, anna);

  app.advance({ hours: 91 * 24 });

  expect((await refresh(app, tokens)).status).toBe(400);
  const later = app.createClient();
  await later.signIn({ email: "anna@example.com", name: "Anna" });
  expect(await later.ok("GET", "/connected-apps")).toEqual([]);
});

test("the apps of somebody deactivated stop working for good", async () => {
  const { app, anna } = await arrange();
  const boris = await app.signUp("Boris");
  const tokens = await connect(app, boris);
  const annasTokens = await connect(app, anna);
  const { id } = await boris.ok<{ id: number }>("GET", "/me");

  await anna.ok("PUT", `/users/${id}/active`, { isActive: false });
  expect(await statusOf(app, tokens)).toBe(401);
  await anna.ok("PUT", `/users/${id}/active`, { isActive: true });

  expect(await statusOf(app, tokens)).toBe(401);
  expect((await refresh(app, tokens)).status).toBe(400);
  expect(await statusOf(app, annasTokens)).toBe(200);
});

test.each([{ mode: "legacy" as const }, { mode: { pin: "2026-07-28" } }])(
  "reads a meeting with a client of protocol $mode",
  async ({ mode }) => {
    const { app, anna } = await arrange();
    await addMeeting(app, "m1", "Anna", "2026-11-01T10:00:00Z");
    await say(app, "m1", 65_000, "Chceme tmavý režim.");
    const tokens = await connect(app, anna);

    const link = `${PUBLIC_URL}/meetings/m1?at=65000`;
    const { text } = await callTool(app, tokens, "read_meeting", { meeting: link }, mode);

    expect(text).toContain("# Schůzka m1");
    expect(text).toContain("- [ ] [1:05] Úkol z m1 (Jan Novák)");
    expect(text).toContain("[1:05] Jan Novák: Chceme tmavý režim.");
  },
);

test("tools show only what the person may read", async () => {
  const { app, anna } = await arrange();
  await app.signUp("Boris");
  await addMeeting(app, "hers", "Anna", "2026-11-01T10:00:00Z");
  await addMeeting(app, "his", "Boris", "2026-11-01T11:00:00Z");
  await say(app, "hers", 0, "tajemství jedna");
  await say(app, "his", 0, "tajemství dvě");
  const tokens = await connect(app, anna);
  const call = (name: string, args = {}) => callTool(app, tokens, name, args);

  for (const { text } of [
    await call("find_meetings"),
    await call("search_transcripts", { words: "tajemstvi" }),
    await call("search_transcripts", { words: "tajemství" }),
    await call("list_tasks"),
  ]) {
    expect(text).not.toContain("his");
  }
  expect((await call("search_transcripts", { words: "jedna" })).text).toContain("tajemství jedna");
  expect(await call("read_meeting", { meeting: "his" })).toMatchObject({ isError: true });
  const shareLink = { meeting: `${PUBLIC_URL}/s/share-his`, parts: "transcript" };
  expect(await call("read_meeting", shareLink)).toMatchObject({ isError: true });

  await app.db
    .updateTable("meeting")
    .set({ shareAccess: "members" })
    .where("id", "=", "his")
    .execute();
  const { text } = await call("read_meeting", shareLink);
  expect(text).toContain("tajemství dvě");
  // The usual link would not open for her.
  expect(text).toContain(`Link: ${shareLink.meeting}`);
});

test("tasks are listed from the person's own meetings, the open apart from the done", async () => {
  const { app, anna } = await arrange();
  await app.signUp("Boris");
  await addMeeting(app, "open", "Anna", "2026-11-01T10:00:00Z");
  await addMeeting(app, "done", "Anna", "2026-11-01T11:00:00Z");
  await addMeeting(app, "shared", "Boris", "2026-11-01T12:00:00Z");
  const { id: userId } = await anna.ok<{ id: number }>("GET", "/me");
  await app.db.insertInto("meetingReader").values({ meetingId: "shared", userId }).execute();
  await app.db.updateTable("actionItem").set({ done: 1 }).where("meetingId", "=", "done").execute();
  const tokens = await connect(app, anna);
  const list = async (args = {}) => {
    const { text } = await callTool(app, tokens, "list_tasks", args);
    return [...text.matchAll(/Úkol z (\w+)/gu)].map(([, id]) => id);
  };

  expect(await list()).toEqual(["open"]);
  expect(await list({ done: true })).toEqual(["done"]);
});

test("meetings are found by day, person and words without accents", async () => {
  const { app, anna } = await arrange();
  await addMeeting(app, "first", "Anna", "2026-10-01T23:30:00Z");
  await addMeeting(app, "second", "Anna", "2026-10-02T00:00:00Z");
  const tokens = await connect(app, anna);
  const find = async (args: object) => {
    const { text } = await callTool(app, tokens, "find_meetings", { ...args });
    return [...text.matchAll(/^ID: (.+)$/gmu)].map(([, id]) => id);
  };

  expect(await find({})).toEqual(["second", "first"]);
  expect(await find({ toDate: "2026-10-01" })).toEqual(["first"]);
  expect(await find({ fromDate: "2026-10-02" })).toEqual(["second"]);
  expect(await find({ person: "novak", words: "rezim first" })).toEqual(["first"]);
  expect(await find({ person: "Boris" })).toEqual([]);
  // Only in a task, and only in a point of the notes.
  expect(await find({ words: "ukol first" })).toEqual(["first"]);
  expect(await find({ words: "pismo" })).toEqual(["second", "first"]);
});

test("no answer is longer than what Codex passes on to its model", async () => {
  const { app, anna } = await arrange();
  for (let i = 0; i < 60; i++) {
    const day = Temporal.PlainDate.from("2026-08-01").add({ days: i }).toString();
    await addMeeting(app, `m${i}`, "Anna", `${day}T10:00:00Z`);
    await say(app, `m${i}`, 0, `příliš ${"žluťoučký kůň ".repeat(28)}`);
  }
  const overview = "Příliš žluťoučký kůň úpěl. ".repeat(40);
  await app.db.updateTable("meeting").set({ overview }).execute();
  await app.db.updateTable("actionItem").set({ text: overview }).execute();
  const tokens = await connect(app, anna);

  for (const [name, args] of [
    ["find_meetings", {}],
    ["search_transcripts", { words: "příliš" }],
    ["list_tasks", {}],
  ] as const) {
    const { text } = await callTool(app, tokens, name, args);
    expect(Buffer.byteLength(text)).toBeLessThan(40_000);
    // It says that there is more.
    expect(text).toMatch(/older meetings|more often/u);
  }
  const older = { words: "příliš", toDate: "2026-08-01" };
  expect((await callTool(app, tokens, "search_transcripts", older)).text).toContain("ID: m0");
});

test("a long transcript is read in parts, each sentence once", async () => {
  const { app, anna } = await arrange();
  await addMeeting(app, "long", "Anna", "2026-11-01T10:00:00Z");
  const sentences = Array.from({ length: 120 }, (_, i) => `věta-${i}. ${"slovo ".repeat(120)}`);
  for (const [i, text] of sentences.entries()) await say(app, "long", i * 30_000, text);
  const tokens = await connect(app, anna);

  const parts: string[] = [];
  for (let fromParagraph: number | null = 0; fromParagraph != null;) {
    const args = { meeting: "long", parts: "transcript", fromParagraph };
    const { text } = await callTool(app, tokens, "read_meeting", args);
    parts.push(text);
    expect(Buffer.byteLength(text)).toBeLessThan(40_000);
    const next = /fromParagraph: (\d+)/u.exec(text)?.[1];
    fromParagraph = next == null ? null : Number(next);
  }

  expect(parts.length).toBeGreaterThan(1);
  const read = [...parts.join("\n").matchAll(/věta-(\d+)\./gu)].map(([, i]) => Number(i));
  expect(read).toEqual(sentences.map((_, i) => i));
});
