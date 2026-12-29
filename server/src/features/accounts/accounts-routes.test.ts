import { settings } from "@tlaf/settings";
import { expect, test } from "vitest";

import { createTestApp } from "#/test/test-app.ts";

const COMPANY = "firma.cz";
const resultOf = (page: URL) => page.searchParams.get("result");

test("the first person becomes the administrator, and closes the door behind them", async () => {
  const { createClient } = await createTestApp();
  const [anna, boris] = [createClient(), createClient()];

  const page = await anna.signIn({ email: "anna@example.com", name: "Anna" }, "/tasks");
  expect(page.pathname).toBe("/sign-in");
  expect(Object.fromEntries(page.searchParams)).toEqual({ next: "/tasks", result: "signed_in" });
  expect(await anna.ok("GET", "/me")).toMatchObject({ name: "Anna", isAdmin: true });

  expect(resultOf(await boris.signIn({ email: "boris@example.com" }))).toBe("no_access");
  expect((await boris.send("GET", "/me")).status).toBe(401);
});

test("an added address waits until its owner signs in, and does not come back", async () => {
  const { signUp, createClient } = await createTestApp();
  const admin = await signUp("Anna", { isAdmin: true });
  await admin.ok("POST", "/access/emails", { email: " Boris@Example.com" });
  expect(await admin.ok("GET", "/access")).toEqual({
    domain: null,
    waiting: ["boris@example.com"],
  });

  const boris = createClient();
  await boris.signIn({ email: "boris@example.com" });

  const { id, isAdmin } = await boris.ok<{ id: number; isAdmin: boolean }>("GET", "/me");
  expect(isAdmin).toBe(false);
  expect(await admin.ok("GET", "/access")).toMatchObject({ waiting: [] });
  await admin.ok("PUT", `/users/${id}/active`, { isActive: false });
  await admin.ok("DELETE", `/users/${id}`);
  expect((await boris.send("GET", "/me")).status).toBe(401);
  expect(await admin.ok("GET", "/access")).toMatchObject({ waiting: [] });
  expect(resultOf(await boris.signIn({ email: "boris@example.com" }))).toBe("no_access");
});

test("every sign-in brings the present picture, and leaves a changed name alone", async () => {
  const { createClient } = await createTestApp();
  const anna = createClient();
  const person = { email: "anna@example.com", name: "Anna" };
  await anna.signIn({ ...person, pictureUrl: "https://lh3.googleusercontent.com/old" });
  await anna.ok("PUT", "/me/name", { name: "Anna Nová" });

  await anna.signIn({ ...person, pictureUrl: "https://lh3.googleusercontent.com/new" });

  expect(await anna.ok("GET", "/me")).toMatchObject({
    name: "Anna Nová",
    pictureUrl: "https://lh3.googleusercontent.com/new",
  });
});

test("an address taken back lets nobody in", async () => {
  const { signUp, createClient } = await createTestApp();
  const admin = await signUp("Anna", { isAdmin: true });
  await admin.ok("POST", "/access/emails", { email: "boris@example.com" });
  await admin.ok("DELETE", "/access/emails/boris@example.com");

  expect(resultOf(await createClient().signIn({ email: "boris@example.com" }))).toBe("no_access");
});

test("somebody with an account cannot be added again", async () => {
  const { signUp } = await createTestApp();
  const admin = await signUp("Anna", { isAdmin: true });
  await signUp("Boris");

  const refused = await admin.send("POST", "/access/emails", { email: "boris@example.com" });

  expect(await refused.json()).toMatchObject({ code: "email_taken" });
});

test("the allowed domain is the one Google vouches for, also for the first person", async () => {
  const { createClient } = await createTestApp({ allowedDomain: COMPANY });
  const signIn = async (email: string, domain: string | null) =>
    resultOf(await createClient().signIn({ email, domain }));

  expect(await signIn("somebody@gmail.com", null)).toBe("no_access");
  // A personal Google account can have any address.
  expect(await signIn("former-colleague@firma.cz", null)).toBe("no_access");
  expect(await signIn("anna@firma.cz", COMPANY)).toBe("signed_in");
  expect(await signIn("boris@firma.cz", COMPANY)).toBe("signed_in");
});

test("an added company address is only for the company's own Google account", async () => {
  const { db, signUp, createClient } = await createTestApp({ allowedDomain: COMPANY });
  const admin = await signUp("Anna", { isAdmin: true });
  await admin.ok("POST", "/access/emails", { email: "boris@firma.cz" });
  await admin.ok("POST", "/access/emails", { email: "friend@example.org" });
  const signIn = async (googleId: string, email: string, domain: string | null) =>
    resultOf(await createClient().signIn({ googleId, email, domain }));

  expect(await signIn("former", "boris@firma.cz", null)).toBe("no_access");
  expect(await signIn("boris", "boris@firma.cz", COMPANY)).toBe("signed_in");
  expect(await signIn("friend", "friend@example.org", null)).toBe("signed_in");

  // Nor does an account that is here already get a company address that way.
  await admin.ok("POST", "/access/emails", { email: "cyril@firma.cz" });
  expect(await signIn("friend", "cyril@firma.cz", null)).toBe("signed_in");
  expect(await admin.ok("GET", "/access")).toMatchObject({ waiting: ["cyril@firma.cz"] });
  await db
    .updateTable("user")
    .set({ googleId: null })
    .where("email", "=", "boris@firma.cz")
    .execute();
  expect(await signIn("former", "boris@firma.cz", null)).toBe("no_access");
});

test("the sign-in page learns who may join, and nothing about who is here", async () => {
  const { createClient, signUp } = await createTestApp({ allowedDomain: COMPANY });
  const readRules = () => createClient().ok("GET", "/access/newcomers");

  expect(await readRules()).toEqual({ domain: COMPANY, isEmpty: true });
  await signUp("Anna");
  expect(await readRules()).toEqual({ domain: COMPANY, isEmpty: false });
});

test("an address Google has not verified lets nobody in", async () => {
  const { createClient } = await createTestApp();
  const page = await createClient().signIn({ email: "anna@example.com", isEmailVerified: false });
  expect(resultOf(page)).toBe("no_access");
});

test("an account belongs to one Google account, whatever its address becomes", async () => {
  const { db, createClient } = await createTestApp();
  // As the migration from passwords leaves it.
  const old = { googleId: null, email: "anna@example.com", name: "Anna", isAdmin: 1 };
  await db
    .insertInto("user")
    .values({ ...old, createdAt: "" })
    .execute();
  const signIn = async (googleId: string, email: string) =>
    resultOf(await createClient().signIn({ googleId, email }));

  expect(await signIn("1", "anna@example.com")).toBe("signed_in");
  expect(await signIn("1", "anna.married@example.com")).toBe("signed_in");
  const accounts = await db.selectFrom("user").select(["googleId", "email"]).execute();
  expect(accounts).toEqual([{ googleId: "1", email: "anna.married@example.com" }]);
  // Whoever gets the old address does not get the account.
  expect(await signIn("2", "anna@example.com")).toBe("no_access");
});

test("adding somebody's new address leaves nothing waiting once they come back", async () => {
  const { signUp } = await createTestApp();
  const [admin, boris] = [await signUp("Anna", { isAdmin: true }), await signUp("Boris")];
  await admin.ok("POST", "/access/emails", { email: "boris@new.example" });

  await boris.signIn({ googleId: "boris@example.com", email: "boris@new.example" });

  expect(await admin.ok("GET", "/access")).toMatchObject({ waiting: [] });
});

test("signing in from two tabs at once works in both", async () => {
  const { createClient } = await createTestApp();
  const anna = createClient();
  const [first, second] = [await anna.leave("/meetings/a"), await anna.leave("/meetings/b")];

  const pages = [
    await anna.comeBack(first, { email: "anna@example.com" }),
    await anna.comeBack(second, { email: "anna@example.com" }),
  ];

  expect(pages.map((page) => resultOf(page))).toEqual(["signed_in", "signed_in"]);
  expect(pages.map((page) => page.searchParams.get("next"))).toEqual([
    "/meetings/a",
    "/meetings/b",
  ]);
});

test("coming back from Google needs having left from this browser", async () => {
  const { createClient } = await createTestApp();
  const [browser, other] = [createClient(), createClient()];
  const state = await browser.leave("/");

  expect(resultOf(await other.comeBack(state, { email: "anna@example.com" }))).toBe("failed");
  expect((await other.send("GET", "/me")).status).toBe(401);
  expect(resultOf(await browser.comeBack(state, { email: "anna@example.com" }))).toBe("signed_in");
});

test("only administrators see and change who may sign in", async () => {
  const { signUp } = await createTestApp();
  const member = await signUp("Boris");

  expect((await member.send("GET", "/access")).status).toBe(403);
  expect((await member.send("POST", "/access/emails", { email: "a@b.cz" })).status).toBe(403);
  expect((await member.send("DELETE", "/access/emails/a@b.cz")).status).toBe(403);
});

test("signing out ends the session on the server", async () => {
  const { signUp, app } = await createTestApp();
  const anna = await signUp("Anna");
  expect((await anna.send("GET", "/me")).status).toBe(200);

  await anna.ok("DELETE", "/session");

  expect((await anna.send("GET", "/me")).status).toBe(401);
  expect((await app.request("/api/me")).status).toBe(401);
});

test("over HTTPS, a neighbouring site cannot plant a session", async () => {
  const { signUp } = await createTestApp({ publicUrl: "https://tlaf.test" });
  const [anna, boris] = [await signUp("Anna"), await signUp("Boris")];
  const [name = "", token = ""] = [...anna.cookies].flat();
  const [planted = ""] = boris.cookies.values();

  // A subdomain can set the plain name, but the browser does not let it set the prefixed one.
  expect(name).toBe("__Host-tlaf_session");
  const both = { cookie: `tlaf_session=${planted}; ${name}=${token}` };
  expect(await (await anna.send("GET", "/me", undefined, both)).json()).toMatchObject({
    name: "Anna",
  });
  const plain = { cookie: `tlaf_session=${planted}` };
  expect((await anna.send("GET", "/me", undefined, plain)).status).toBe(401);
  await anna.ok("DELETE", "/session");
  expect(anna.cookies.size).toBe(0);
});

test("over HTTPS, a plain cookie cannot start a Google sign-in for another browser", async () => {
  const { createClient } = await createTestApp({ publicUrl: "https://tlaf.test" });
  const [browser, other] = [createClient(), createClient()];
  const state = await browser.leave("/");
  const [attempt = ""] = browser.cookies.values();
  other.cookies.set(`tlaf_sign_in_${state}`, attempt);

  expect(resultOf(await other.comeBack(state, { email: "anna@example.com" }))).toBe("failed");
  expect((await other.send("GET", "/me")).status).toBe(401);
  expect(resultOf(await browser.comeBack(state, { email: "anna@example.com" }))).toBe("signed_in");
  expect([...browser.cookies.keys()]).toEqual(["__Host-tlaf_session"]);
});

test("a session is checked before the body limit, which still applies after sign-in", async () => {
  const { createClient, signUp } = await createTestApp();
  const email = "a".repeat(settings.recording.maxChunkBytes);

  const anonymous = await createClient().send("POST", "/access/emails", { email });
  expect(anonymous.status).toBe(401);
  expect(anonymous.headers.has("content-security-policy")).toBe(true);

  const admin = await signUp("Anna", { isAdmin: true });
  const refused = await admin.send("POST", "/access/emails", { email });

  expect(refused.status).toBe(400);
  expect(refused.headers.has("content-security-policy")).toBe(true);
  expect(await refused.json()).toEqual({
    code: "invalid_request",
    message: "The request is too large",
  });
});

test("a request without a body to read is answered before all of it has arrived", async () => {
  const { app } = await createTestApp();
  // Whoever leaves many of these open must not fill the memory.
  const unfinished = { body: new ReadableStream(), duplex: "half" } as const;

  const response = await app.request("/api/session", { method: "DELETE", ...unfinished });

  expect(response.status).toBe(204);
});

test("sign-ins that nobody finished do not pile up in the browser", async () => {
  const { createClient } = await createTestApp({ publicUrl: "https://tlaf.test" });
  const client = createClient();
  const states: string[] = [];
  for (let i = 0; i < 7; i++) states.push(await client.leave("/"));

  expect(client.cookies.size).toBe(5);
  const [first = "", last = ""] = [states[0], states.at(-1)];
  expect(resultOf(await client.comeBack(first, { email: "anna@example.com" }))).toBe("failed");
  expect(resultOf(await client.comeBack(last, { email: "anna@example.com" }))).toBe("signed_in");
});

const REVIEWER_TOKEN = "r".repeat(32);
const reviewerLink = (token: string) => `/session/reviewer?token=${token}`;
const resultOfLink = (response: Response) =>
  resultOf(new URL(response.headers.get("location") ?? ""));

test("the reviewer's link opens one ordinary account, until it is deactivated", async () => {
  const { signUp, createClient } = await createTestApp({ reviewerToken: REVIEWER_TOKEN });
  const admin = await signUp("Anna", { isAdmin: true });
  const [first, second] = [createClient(), createClient()];

  expect(resultOfLink(await first.send("GET", reviewerLink(REVIEWER_TOKEN)))).toBe("signed_in");
  expect(resultOfLink(await second.send("GET", reviewerLink(REVIEWER_TOKEN)))).toBe("signed_in");
  const { id, isAdmin } = await first.ok<{ id: number; isAdmin: boolean }>("GET", "/me");
  expect(isAdmin).toBe(false);
  expect(await second.ok("GET", "/me")).toMatchObject({ id });

  await admin.ok("PUT", `/users/${id}/active`, { isActive: false });
  expect((await first.send("GET", "/me")).status).toBe(401);
  expect(resultOfLink(await first.send("GET", reviewerLink(REVIEWER_TOKEN)))).toBe("deactivated");
});

test("the reviewer's link lets nobody in with a wrong token, or when it is off", async () => {
  for (const reviewerToken of [REVIEWER_TOKEN, null]) {
    const { signUp, createClient } = await createTestApp({ reviewerToken });
    await signUp("Anna", { isAdmin: true });
    for (const path of [reviewerLink("wrong"), reviewerLink("null"), "/session/reviewer"]) {
      const client = createClient();
      expect(resultOfLink(await client.send("GET", path))).toBe("no_access");
      expect((await client.send("GET", "/me")).status).toBe(401);
    }
  }
});

test("a reviewer on an empty server does not take the place of the administrator", async () => {
  const { createClient } = await createTestApp({ reviewerToken: REVIEWER_TOKEN });
  const [reviewer, anna] = [createClient(), createClient()];

  expect(resultOfLink(await reviewer.send("GET", reviewerLink(REVIEWER_TOKEN)))).toBe("no_access");
  await anna.signIn({ email: "anna@example.com" });
  expect(await anna.ok("GET", "/me")).toMatchObject({ isAdmin: true });
});

async function administratorAndMember() {
  const app = await createTestApp();
  const { signUp } = app;
  const [admin, member] = [await signUp("Anna", { isAdmin: true }), await signUp("Boris")];
  const idOf = async (client: typeof admin) => (await client.ok<{ id: number }>("GET", "/me")).id;
  return { ...app, admin, member, adminId: await idOf(admin), memberId: await idOf(member) };
}

test("a deactivated account is locked, and opens again as it was", async () => {
  const { signUp, admin, member, memberId } = await administratorAndMember();
  await admin.ok("PUT", `/users/${memberId}/admin`, { isAdmin: true });

  await admin.ok("PUT", `/users/${memberId}/active`, { isActive: false });
  expect((await member.send("GET", "/me")).status).toBe(401);
  expect(resultOf(await member.signIn({ email: "boris@example.com" }))).toBe("deactivated");
  expect(await admin.ok("GET", "/users")).toMatchObject([
    { name: "Anna", isActive: true },
    { name: "Boris", isActive: false },
  ]);
  const cyril = await signUp("Cyril");
  expect(await cyril.ok("GET", "/users")).toMatchObject([{ name: "Anna" }, { name: "Cyril" }]);

  await admin.ok("PUT", `/users/${memberId}/active`, { isActive: true });
  expect((await member.send("GET", "/me")).status).toBe(401);
  expect(resultOf(await member.signIn({ email: "boris@example.com" }))).toBe("signed_in");
  expect(await member.ok("GET", "/me")).toMatchObject({ isAdmin: true });
});

test("only a deactivated account can be deleted", async () => {
  const { admin, memberId } = await administratorAndMember();

  expect((await admin.send("DELETE", `/users/${memberId}`)).status).toBe(403);
  await admin.ok("PUT", `/users/${memberId}/active`, { isActive: false });
  await admin.ok("DELETE", `/users/${memberId}`);

  expect(await admin.ok("GET", "/users")).toHaveLength(1);
});

test("members manage nobody, and administrators not themselves", async () => {
  const { admin, member, adminId } = await administratorAndMember();

  for (const client of [admin, member]) {
    const statuses = [
      await client.send("PUT", `/users/${adminId}/admin`, { isAdmin: false }),
      await client.send("PUT", `/users/${adminId}/active`, { isActive: false }),
      await client.send("DELETE", `/users/${adminId}`),
    ].map(({ status }) => status);
    expect(statuses).toEqual([403, 403, 403]);
  }
});

test("two administrators cannot take the role from each other at the same moment", async () => {
  const { admin, member, adminId, memberId } = await administratorAndMember();
  await admin.ok("PUT", `/users/${memberId}/admin`, { isAdmin: true });

  await Promise.all([
    admin.send("PUT", `/users/${memberId}/admin`, { isAdmin: false }),
    member.send("PUT", `/users/${adminId}/active`, { isActive: false }),
  ]);

  const statuses = [await admin.send("GET", "/access"), await member.send("GET", "/access")];
  expect(statuses.filter(({ status }) => status === 200)).toHaveLength(1);
});
