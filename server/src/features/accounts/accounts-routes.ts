import { createRoute, z } from "@hono/zod-openapi";

import {
  errorResponses,
  jsonBody,
  jsonResponse,
  noContent,
} from "#/shared/http/openapi-helpers.ts";
import { createRouter } from "#/shared/http/router.ts";
import { logger } from "#/shared/logger.ts";

import {
  allowEmail,
  deleteUser,
  hasUsers,
  MAX_NAME_LENGTH,
  setActive,
  setAdmin,
} from "./accounts-store.ts";

import type { Sessions } from "#/shared/auth/sessions.ts";
import type { Database } from "#/shared/db/schema.ts";
import type { Clock } from "#/shared/time.ts";
import type { Kysely } from "kysely";

const log = logger.child({ module: "accounts" });

const Email = z.string().trim().toLowerCase().pipe(z.email());
const Name = z.string().trim().min(1).max(MAX_NAME_LENGTH);

const UserSchema = z
  .object({
    id: z.int(),
    email: z.string(),
    name: z.string(),
    pictureUrl: z.string().nullable(),
    isAdmin: z.boolean(),
  })
  .openapi("User");

const PersonSchema = UserSchema.extend({
  /** Not deactivated. */
  isActive: z.boolean(),
  /** When they first signed in. */
  createdAt: z.iso.datetime(),
}).openapi("Person");

const AccessSchema = z
  .object({
    /** The Google Workspace domain whose people may all sign in. Set on the server. */
    domain: z.string().nullable(),
    /** Added people who have not signed in yet. */
    waiting: z.array(z.string()),
  })
  .openapi("Access");

const NotePreferencesSchema = z
  .object({
    /** Names and terms to spell right, one per line. */
    glossary: z.string().max(5000),
    /** How to write the notes, in the person's own words. */
    noteInstructions: z.string().max(2000),
  })
  .openapi("NotePreferences");

const UserParams = z.object({ userId: z.coerce.number().int().positive() });
const EmailParams = z.object({ email: Email });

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
  summary: "Everybody with an account. Only administrators also get the deactivated ones.",
  responses: { 200: jsonResponse(z.array(PersonSchema), "The accounts."), ...errorResponses },
});

const setAdminRoute = createRoute({
  method: "put",
  path: "/users/{userId}/admin",
  operationId: "setAdmin",
  summary: "Makes somebody else an administrator or a member. Administrators only.",
  request: { params: UserParams, body: jsonBody(z.object({ isAdmin: z.boolean() })) },
  responses: { 204: noContent, ...errorResponses },
});

const setActiveRoute = createRoute({
  method: "put",
  path: "/users/{userId}/active",
  operationId: "setActive",
  summary: "Locks somebody else's account or opens it again. Administrators only.",
  request: { params: UserParams, body: jsonBody(z.object({ isActive: z.boolean() })) },
  responses: { 204: noContent, ...errorResponses },
});

const deleteUserRoute = createRoute({
  method: "delete",
  path: "/users/{userId}",
  operationId: "deleteUser",
  summary: "Deletes a deactivated account with all its meetings. Administrators only.",
  request: { params: UserParams },
  responses: { 204: noContent, ...errorResponses },
});

const getAccessRoute = createRoute({
  method: "get",
  path: "/access",
  operationId: "getAccess",
  summary: "Who may sign in besides the accounts. Administrators only.",
  responses: { 200: jsonResponse(AccessSchema, "Who may sign in."), ...errorResponses },
});

const getNewcomerRulesRoute = createRoute({
  method: "get",
  path: "/access/newcomers",
  operationId: "getNewcomerRules",
  summary: "Who may sign in for the first time. For the sign-in page, so it needs no account.",
  responses: {
    200: jsonResponse(
      z.object({
        /** Everybody from this Google Workspace domain. Null lets in only added people. */
        domain: z.string().nullable(),
        /** Nobody has signed in yet: the first person becomes the administrator. */
        isEmpty: z.boolean(),
      }),
      "The rules.",
    ),
    ...errorResponses,
  },
});

const allowEmailRoute = createRoute({
  method: "post",
  path: "/access/emails",
  operationId: "allowEmail",
  summary: "Lets somebody sign in. Administrators only.",
  request: { body: jsonBody(z.object({ email: Email })) },
  responses: { 204: noContent, ...errorResponses },
});

const disallowEmailRoute = createRoute({
  method: "delete",
  path: "/access/emails/{email}",
  operationId: "disallowEmail",
  summary: "Takes back an address that has not signed in yet. Administrators only.",
  request: { params: EmailParams },
  responses: { 204: noContent, ...errorResponses },
});

export type AccountsDependencies = {
  db: Kysely<Database>;
  sessions: Sessions;
  allowedDomain: string | null;
  now: Clock;
};

export function createAccountsRoutes({ db, sessions, allowedDomain, now }: AccountsDependencies) {
  return createRouter()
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
      const { isAdmin: seesDeactivated } = await sessions.requireUser(c);
      const users = await db
        .selectFrom("user")
        .select(["id", "email", "name", "pictureUrl", "isAdmin", "deactivatedAt", "createdAt"])
        .$if(!seesDeactivated, (query) => query.where("deactivatedAt", "is", null))
        .orderBy((eb) => eb("deactivatedAt", "is not", null))
        .orderBy("name")
        .execute();
      return c.json(
        users.map(({ deactivatedAt, isAdmin, ...user }) => ({
          ...user,
          isAdmin: isAdmin === 1,
          isActive: deactivatedAt == null,
        })),
        200,
      );
    })
    .openapi(setAdminRoute, async (c) => {
      const { id } = await sessions.requireAdmin(c);
      const { userId } = c.req.valid("param");
      const { isAdmin } = c.req.valid("json");
      await setAdmin(db, { adminId: id, userId }, isAdmin);
      log.info({ adminId: id, userId, isAdmin }, "Role changed");
      return c.body(null, 204);
    })
    .openapi(setActiveRoute, async (c) => {
      const { id } = await sessions.requireAdmin(c);
      const { userId } = c.req.valid("param");
      const { isActive } = c.req.valid("json");
      await setActive(db, now(), { adminId: id, userId }, isActive);
      log.info({ adminId: id, userId, isActive }, "Account locked or opened");
      return c.body(null, 204);
    })
    .openapi(deleteUserRoute, async (c) => {
      const { id } = await sessions.requireAdmin(c);
      const { userId } = c.req.valid("param");
      await deleteUser(db, { adminId: id, userId });
      log.info({ adminId: id, userId }, "Account deleted");
      return c.body(null, 204);
    })
    .openapi(getAccessRoute, async (c) => {
      await sessions.requireAdmin(c);
      const waiting = await db
        .selectFrom("allowedEmail")
        .select("email")
        .orderBy("email")
        .execute();
      return c.json({ domain: allowedDomain, waiting: waiting.map(({ email }) => email) }, 200);
    })
    .openapi(getNewcomerRulesRoute, async (c) =>
      c.json({ domain: allowedDomain, isEmpty: !(await hasUsers(db)) }, 200),
    )
    .openapi(allowEmailRoute, async (c) => {
      const { id } = await sessions.requireAdmin(c);
      const { email } = c.req.valid("json");
      await allowEmail(db, now(), email);
      log.info({ userId: id, email }, "Address added");
      return c.body(null, 204);
    })
    .openapi(disallowEmailRoute, async (c) => {
      const { id } = await sessions.requireAdmin(c);
      const { email } = c.req.valid("param");
      await db.deleteFrom("allowedEmail").where("email", "=", email).execute();
      log.info({ userId: id, email }, "Address removed");
      return c.body(null, 204);
    });
}
