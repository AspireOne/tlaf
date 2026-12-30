import { createRoute, z } from "@hono/zod-openapi";

import {
  errorResponses,
  jsonBody,
  jsonResponse,
  noContent,
} from "#/shared/http/openapi-helpers.ts";
import { createRouter } from "#/shared/http/router.ts";
import { logger } from "#/shared/logger.ts";

import { identifyClient, isLoopback, type FetchClientMetadata } from "./oauth/oauth-client.ts";
import { deleteGrant, issueCode, listGrants } from "./oauth/oauth-store.ts";
import { createPendingRequests } from "./oauth/pending-request.ts";

import type { OAuthDependencies } from "./oauth/oauth-routes.ts";

const log = logger.child({ module: "connected-apps" });

const ConnectedAppSchema = z
  .object({
    id: z.int(),
    /** What the app calls itself. */
    name: z.string(),
    /** Whose app it is. Unlike the name, nobody can make this up. */
    host: z.string(),
    createdAt: z.iso.datetime(),
    lastUsedAt: z.iso.datetime().nullable(),
  })
  .openapi("ConnectedApp");

const AppRequestSchema = z
  .object({
    name: z.string(),
    host: z.string(),
    /** The site that gets the access. Null for an app on the person's own computer. */
    returnsTo: z.string().nullable(),
  })
  .openapi("AppRequest");

const RequestParams = z.object({ requestId: z.string().regex(/^[\w-]+$/u) });

const listConnectedAppsRoute = createRoute({
  method: "get",
  path: "/connected-apps",
  operationId: "listConnectedApps",
  summary: "The apps you let read your meetings, newest first.",
  responses: {
    200: jsonResponse(z.array(ConnectedAppSchema), "The apps."),
    ...errorResponses,
  },
});

const disconnectAppRoute = createRoute({
  method: "delete",
  path: "/connected-apps/{appId}",
  operationId: "disconnectApp",
  summary: "Takes the access back at once.",
  request: { params: z.object({ appId: z.coerce.number().int().positive() }) },
  responses: { 204: noContent, ...errorResponses },
});

const getAppRequestRoute = createRoute({
  method: "get",
  path: "/connected-apps/requests/{requestId}",
  operationId: "getAppRequest",
  summary: "Which app wants to be connected in this browser.",
  request: { params: RequestParams },
  responses: { 200: jsonResponse(AppRequestSchema, "The app."), ...errorResponses },
});

const answerAppRequestRoute = createRoute({
  method: "post",
  path: "/connected-apps/requests/{requestId}",
  operationId: "answerAppRequest",
  summary: "Lets the app read your meetings, or refuses it.",
  request: { params: RequestParams, body: jsonBody(z.object({ isAllowed: z.boolean() })) },
  responses: {
    200: jsonResponse(
      z.object({ redirectUrl: z.string() }),
      "Where the browser takes the answer to the app.",
    ),
    ...errorResponses,
  },
});

export type AppRoutesDependencies = OAuthDependencies & {
  fetchClientMetadata: FetchClientMetadata;
};

/** What the web app needs to connect apps, to list them and to disconnect them. */
export function createAppRoutes(deps: AppRoutesDependencies) {
  const { db, sessions, publicUrl, fetchClientMetadata, now } = deps;
  const pendingRequests = createPendingRequests(sessions);

  return createRouter()
    .openapi(listConnectedAppsRoute, async (c) => {
      const { id: userId } = await sessions.requireUser(c);
      const grants = await listGrants(db, now(), userId);
      return c.json(
        grants.map(({ id, clientId, clientName, createdAt, lastUsedAt }) => ({
          ...{ id, name: clientName, host: new URL(clientId).host, createdAt, lastUsedAt },
        })),
        200,
      );
    })
    .openapi(disconnectAppRoute, async (c) => {
      const { id: userId } = await sessions.requireUser(c);
      const { appId } = c.req.valid("param");
      await deleteGrant(db, userId, appId);
      log.info({ userId, grantId: appId }, "App disconnected");
      return c.body(null, 204);
    })
    .openapi(getAppRequestRoute, async (c) => {
      await sessions.requireUser(c);
      const { clientId, redirectUri } = pendingRequests.read(c, c.req.valid("param").requestId);
      const { clientName } = await identifyClient(fetchClientMetadata, clientId, redirectUri);
      const redirect = new URL(redirectUri);
      return c.json(
        {
          name: clientName,
          host: new URL(clientId).host,
          returnsTo: isLoopback(redirect) ? null : redirect.host,
        },
        200,
      );
    })
    .openapi(answerAppRequestRoute, async (c) => {
      await sessions.requireUser(c);
      const { requestId } = c.req.valid("param");
      const { isAllowed } = c.req.valid("json");
      const request = pendingRequests.read(c, requestId);
      const { clientId, redirectUri, state } = request;
      // Also before refusing it: otherwise this would lead to any address somebody made up.
      const client = await identifyClient(fetchClientMetadata, clientId, redirectUri);
      // Again: they may have been signed out while the app's website was answering.
      const { id: userId } = await sessions.requireUser(c);
      const redirect = new URL(redirectUri);
      if (state != null) redirect.searchParams.set("state", state);
      // RFC 9207: says which server the answer is from.
      redirect.searchParams.set("iss", publicUrl);
      if (isAllowed) {
        redirect.searchParams.set("code", await issueCode(db, now(), userId, client, request));
      } else {
        redirect.searchParams.set("error", "access_denied");
      }
      pendingRequests.forget(c, requestId);
      log.info({ userId, clientId, isAllowed }, "Somebody decided about an app");
      return c.json({ redirectUrl: redirect.href }, 200);
    });
}
