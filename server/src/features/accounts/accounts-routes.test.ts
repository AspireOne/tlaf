import { settings } from "@tlaf/settings";
import { expect, test } from "vitest";

import { createTestApp, PASSWORD, tokenOf } from "#/test/test-app.ts";

const { accounts } = settings;

test("an invitation creates one account and signs it in", async () => {
  const { signUp, createClient } = await createTestApp();
  const admin = await signUp("Anna", { isAdmin: true });
  const { url } = await admin.ok<{ url: string }>("POST", "/invitations");
  const token = tokenOf(url);
  const account = { name: "Boris", email: "Boris@Example.com ", password: PASSWORD };

  const boris = createClient();
  await boris.ok("POST", `/invitations/${token}/accept`, account);

  expect(await boris.ok("GET", "/me")).toMatchObject({
    ...{ name: "Boris", email: "boris@example.com", isAdmin: false },
  });
  const second = await createClient().send("POST", `/invitations/${token}/accept`, {
    ...account,
    email: "cyril@example.com",
  });
  expect(await second.json()).toMatchObject({ code: "invitation_invalid" });
});

test("a taken email leaves the invitation usable", async () => {
  const { signUp, createClient } = await createTestApp();
  const admin = await signUp("Anna", { isAdmin: true });
  const { url } = await admin.ok<{ url: string }>("POST", "/invitations");
  const path = `/invitations/${tokenOf(url)}`;

  const refused = await createClient().send("POST", `${path}/accept`, {
    ...{ name: "Anna", email: "anna@example.com", password: PASSWORD },
  });

  expect(await refused.json()).toMatchObject({ code: "email_taken" });
  expect(await admin.ok("GET", path)).toEqual({ valid: true });
});

test("invitations expire", async () => {
  const { signUp, advance } = await createTestApp();
  const admin = await signUp("Anna", { isAdmin: true });
  const { url } = await admin.ok<{ url: string }>("POST", "/invitations");

  advance({ hours: accounts.invitationDays * 24 });

  expect(await admin.ok("GET", `/invitations/${tokenOf(url)}`)).toEqual({ valid: false });
});

test("only administrators see the accounts and invite", async () => {
  const { signUp } = await createTestApp();
  const member = await signUp("Boris");

  expect((await member.send("GET", "/users")).status).toBe(403);
  expect((await member.send("POST", "/invitations")).status).toBe(403);
});

test("signing out ends the session on the server", async () => {
  const { signUp, app } = await createTestApp();
  const anna = await signUp("Anna");
  const before = await anna.send("GET", "/me");
  expect(before.status).toBe(200);

  await anna.ok("DELETE", "/session");

  expect((await anna.send("GET", "/me")).status).toBe(401);
  expect((await app.request("/api/me")).status).toBe(401);
});

test("password guessing is stopped, and forgiven after a while", async () => {
  const { signUp, createClient, advance } = await createTestApp();
  await signUp("Anna");
  const signIn = (password: string) =>
    createClient().send("POST", "/session", { email: "anna@example.com", password });

  for (let i = 0; i < accounts.maxFailedSignIns; i++) {
    expect(await (await signIn("wrong")).json()).toMatchObject({ code: "wrong_credentials" });
  }

  expect(await (await signIn(PASSWORD)).json()).toMatchObject({ code: "too_many_attempts" });
  advance({ minutes: accounts.failedSignInWindowMinutes });
  expect((await signIn(PASSWORD)).status).toBe(204);
});

test("changing the password needs the current one and signs other browsers out", async () => {
  const { signUp, createClient } = await createTestApp();
  const anna = await signUp("Anna");
  const elsewhere = createClient();
  const email = "anna@example.com";
  await elsewhere.ok("POST", "/session", { email, password: PASSWORD });
  const newPassword = "another password";

  const refused = await anna.send("PUT", "/me/password", {
    ...{ currentPassword: "wrong", newPassword },
  });
  expect(await refused.json()).toMatchObject({ code: "wrong_credentials" });
  await anna.ok("PUT", "/me/password", { currentPassword: PASSWORD, newPassword });

  expect((await anna.send("GET", "/me")).status).toBe(200);
  expect((await elsewhere.send("GET", "/me")).status).toBe(401);
  await createClient().ok("POST", "/session", { email, password: newPassword });
});

test("an administrator resets passwords and deletes accounts, but not their own", async () => {
  const { signUp, createClient } = await createTestApp();
  const admin = await signUp("Anna", { isAdmin: true });
  const member = await signUp("Boris");
  const idOf = async (client: typeof admin) => (await client.ok<{ id: number }>("GET", "/me")).id;
  const [adminId, memberId] = [await idOf(admin), await idOf(member)];

  for (const [client, id] of [
    [member, adminId],
    [admin, adminId],
  ] as const) {
    expect((await client.send("POST", `/users/${id}/password`)).status).toBe(403);
    expect((await client.send("DELETE", `/users/${id}`)).status).toBe(403);
  }

  const { password } = await admin.ok<{ password: string }>("POST", `/users/${memberId}/password`);
  expect((await member.send("GET", "/me")).status).toBe(401);
  await member.ok("POST", "/session", { email: "boris@example.com", password });
  await admin.ok("DELETE", `/users/${memberId}`);
  expect((await member.send("GET", "/me")).status).toBe(401);
  expect(
    (await createClient().send("POST", "/session", { email: "boris@example.com", password }))
      .status,
  ).toBe(401);
});
