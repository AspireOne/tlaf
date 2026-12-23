import { createRoute, z } from "@hono/zod-openapi";
import { settings } from "@tlaf/settings";

import { AppError } from "#/shared/http/errors.ts";
import {
  errorResponses,
  jsonBody,
  jsonResponse,
  noContent,
} from "#/shared/http/openapi-helpers.ts";
import { createRouter } from "#/shared/http/router.ts";
import { logger } from "#/shared/logger.ts";

import {
  acceptInvitation,
  createInvitation,
  deleteUser,
  invitationUrl,
  isInvitationValid,
  resetPassword,
  setPassword,
} from "./accounts-store.ts";
import { createFailedSignIns } from "./failed-sign-ins.ts";
import { hashPassword, verifyPassword } from "./passwords.ts";

import type { Sessions } from "#/shared/auth/sessions.ts";
import type { Database } from "#/shared/db/schema.ts";
import type { Clock } from "#/shared/time.ts";
import type { Context } from "hono";
import type { Kysely } from "kysely";

const log = logger.child({ module: "accounts" });

const Email = z.string().trim().toLowerCase().pipe(z.email());
/** The limit keeps hashing affordable. */
const Name = z.string().trim().min(1).max(100);
const Password = z.string().min(settings.accounts.minPasswordLength).max(200);

const UserSchema = z
  .object({ id: z.int(), email: z.string(), name: z.string(), isAdmin: z.boolean() })
  .openapi("User");

const NotePreferencesSchema = z
  .object({
    /** Names and terms to spell right, one per line. */
    glossary: z.string().max(5000),
    /** How to write the notes, in the person's own words. */
    noteInstructions: z.string().max(2000),
  })
  .openapi("NotePreferences");

const UserParams = z.object({ userId: z.coerce.number().int().positive() });
const TokenParams = z.object({ token: z.string() });

const signInRoute = createRoute({
  method: "post",
  path: "/session",
  operationId: "signIn",
  request: { body: jsonBody(z.object({ email: Email, password: z.string().max(200) })) },
  responses: { 204: noContent, ...errorResponses },
});

const signOutRoute = createRoute({
  method: "delete",
  path: "/session",
  operationId: "signOut",
  responses: { 204: noContent, ...errorResponses },
});

const getMeRoute = createRoute({
  method: "get",
  path: "/me",
  operationId: "getMe",
  responses: { 200: jsonResponse(UserSchema, "The signed-in person."), ...errorResponses },
});

const renameMeRoute = createRoute({
  method: "put",
  path: "/me/name",
  operationId: "renameMe",
  request: { body: jsonBody(z.object({ name: Name })) },
  responses: { 204: noContent, ...errorResponses },
});

const changePasswordRoute = createRoute({
  method: "put",
  path: "/me/password",
  operationId: "changePassword",
  summary: "Changes the password and signs out every other browser.",
  request: {
    body: jsonBody(z.object({ currentPassword: z.string().max(200), newPassword: Password })),
  },
  responses: { 204: noContent, ...errorResponses },
});

const getNotePreferencesRoute = createRoute({
  method: "get",
  path: "/me/note-preferences",
  operationId: "getNotePreferences",
  responses: {
    200: jsonResponse(NotePreferencesSchema, "What the notes of your meetings follow."),
    ...errorResponses,
  },
});

const setNotePreferencesRoute = createRoute({
  method: "put",
  path: "/me/note-preferences",
  operationId: "setNotePreferences",
  request: { body: jsonBody(NotePreferencesSchema) },
  responses: { 204: noContent, ...errorResponses },
});

const listUsersRoute = createRoute({
  method: "get",
  path: "/users",
  operationId: "listUsers",
  summary: "Every account. Administrators only.",
  responses: { 200: jsonResponse(z.array(UserSchema), "Every account."), ...errorResponses },
});

const deleteUserRoute = createRoute({
  method: "delete",
  path: "/users/{userId}",
  operationId: "deleteUser",
  summary: "Deletes somebody else's account with all its meetings. Administrators only.",
  request: { params: UserParams },
  responses: { 204: noContent, ...errorResponses },
});

const resetPasswordRoute = createRoute({
  method: "post",
  path: "/users/{userId}/password",
  operationId: "resetPassword",
  summary: "Replaces somebody else's password with a random one. Administrators only.",
  request: { params: UserParams },
  responses: {
    200: jsonResponse(z.object({ password: z.string() }), "The new password."),
    ...errorResponses,
  },
});

const createInvitationRoute = createRoute({
  method: "post",
  path: "/invitations",
  operationId: "createInvitation",
  summary: "Creates a link that lets one person create an account. Administrators only.",
  responses: {
    201: jsonResponse(z.object({ url: z.string(), expiresAt: z.string() }), "The invitation."),
    ...errorResponses,
  },
});

const getInvitationRoute = createRoute({
  method: "get",
  path: "/invitations/{token}",
  operationId: "getInvitation",
  request: { params: TokenParams },
  responses: {
    200: jsonResponse(z.object({ valid: z.boolean() }), "Whether it can still be used."),
    ...errorResponses,
  },
});

const acceptInvitationRoute = createRoute({
  method: "post",
  path: "/invitations/{token}/accept",
  operationId: "acceptInvitation",
  summary: "Creates the account and signs in.",
  request: {
    params: TokenParams,
    body: jsonBody(z.object({ email: Email, name: Name, password: Password })),
  },
  responses: { 204: noContent, ...errorResponses },
});

export type AccountsDependencies = {
  db: Kysely<Database>;
  sessions: Sessions;
  publicUrl: string;
  now: Clock;
};

export function createAccountsRoutes({ db, sessions, publicUrl, now }: AccountsDependencies) {
  const failedSignIns = createFailedSignIns(now);
  /** Checked for unknown emails, so that the answer takes as long as for known ones. */
  const decoyHash = hashPassword("");

  /** Returns the account's ID, or throws. Counts failures, whichever form the guess came from. */
  async function checkPassword(email: string, password: string): Promise<number> {
    if (failedSignIns.isBlocked(email)) {
      log.warn({ email }, "Password check blocked after too many failures");
      throw new AppError("too_many_attempts", "Too many failed attempts; try again later");
    }
    const user = await db
      .selectFrom("user")
      .select(["id", "passwordHash"])
      .where("email", "=", email)
      .executeTakeFirst();
    const matches = await verifyPassword(password, user?.passwordHash ?? (await decoyHash));
    if (user == null || !matches) {
      failedSignIns.record(email);
      log.warn({ email }, "Wrong email or password");
      throw new AppError("wrong_credentials", "Wrong email or password");
    }
    // Checking takes a moment, in which the password may have been reset.
    const current = await db
      .selectFrom("user")
      .select("id")
      .where("id", "=", user.id)
      .where("passwordHash", "=", user.passwordHash)
      .executeTakeFirst();
    if (current == null) throw new AppError("wrong_credentials", "The password just changed");
    failedSignIns.clear(email);
    return user.id;
  }

  /** An administrator manages others here, and their own account in their own settings. */
  async function requireOtherUser(c: Context, userId: number): Promise<void> {
    const { id } = await sessions.requireAdmin(c);
    if (id === userId) throw new AppError("forbidden", "This is your own account");
  }

  return createRouter()
    .openapi(signInRoute, async (c) => {
      const { email, password } = c.req.valid("json");
      const userId = await checkPassword(email, password);
      await sessions.start(c, userId);
      log.info({ userId }, "Signed in");
      return c.body(null, 204);
    })
    .openapi(signOutRoute, async (c) => {
      await sessions.end(c);
      return c.body(null, 204);
    })
    .openapi(getMeRoute, async (c) => c.json(await sessions.requireUser(c), 200))
    .openapi(renameMeRoute, async (c) => {
      const { id } = await sessions.requireUser(c);
      await db.updateTable("user").set(c.req.valid("json")).where("id", "=", id).execute();
      return c.body(null, 204);
    })
    .openapi(changePasswordRoute, async (c) => {
      const { id, email } = await sessions.requireUser(c);
      const { currentPassword, newPassword } = c.req.valid("json");
      await checkPassword(email, currentPassword);
      await setPassword(db, id, newPassword);
      await sessions.start(c, id);
      log.info({ userId: id }, "Password changed");
      return c.body(null, 204);
    })
    .openapi(getNotePreferencesRoute, async (c) => {
      const { id } = await sessions.requireUser(c);
      const row = await db
        .selectFrom("user")
        .select(["glossary", "noteInstructions"])
        .where("id", "=", id)
        .executeTakeFirstOrThrow();
      return c.json(row, 200);
    })
    .openapi(setNotePreferencesRoute, async (c) => {
      const { id } = await sessions.requireUser(c);
      await db.updateTable("user").set(c.req.valid("json")).where("id", "=", id).execute();
      return c.body(null, 204);
    })
    .openapi(listUsersRoute, async (c) => {
      await sessions.requireAdmin(c);
      const users = await db
        .selectFrom("user")
        .select(["id", "email", "name", "isAdmin"])
        .orderBy("name")
        .execute();
      return c.json(
        users.map((user) => ({ ...user, isAdmin: user.isAdmin === 1 })),
        200,
      );
    })
    .openapi(deleteUserRoute, async (c) => {
      const { userId } = c.req.valid("param");
      await requireOtherUser(c, userId);
      await deleteUser(db, userId);
      log.info({ userId }, "Account deleted");
      return c.body(null, 204);
    })
    .openapi(resetPasswordRoute, async (c) => {
      const { userId } = c.req.valid("param");
      await requireOtherUser(c, userId);
      const password = await resetPassword(db, { id: userId });
      log.info({ userId }, "Password reset");
      return c.json({ password }, 200);
    })
    .openapi(createInvitationRoute, async (c) => {
      const { id } = await sessions.requireAdmin(c);
      const { token, expiresAt } = await createInvitation(db, now(), { makesAdmin: false });
      log.info({ userId: id }, "Invitation created");
      return c.json({ url: invitationUrl(publicUrl, token), expiresAt }, 201);
    })
    .openapi(getInvitationRoute, async (c) => {
      const { token } = c.req.valid("param");
      return c.json({ valid: await isInvitationValid(db, now(), token) }, 200);
    })
    .openapi(acceptInvitationRoute, async (c) => {
      const { token } = c.req.valid("param");
      const userId = await acceptInvitation(db, now(), token, c.req.valid("json"));
      await sessions.start(c, userId);
      log.info({ userId }, "Account created");
      return c.body(null, 204);
    });
}
