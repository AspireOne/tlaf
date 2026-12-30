import { bodyLimit } from "hono/body-limit";
import { z } from "zod";

import {
  MCP_METADATA_PATH,
  MCP_PATH,
  OAUTH_PATHS,
  READ_MEETINGS,
} from "#/features/connected-apps/endpoints.ts";
import { createRouter } from "#/shared/http/router.ts";
import { logger } from "#/shared/logger.ts";

import { OAuthError } from "./oauth-error.ts";
import { exchangeCode, refreshTokens, type RecentRefreshes } from "./oauth-store.ts";
import { createPendingRequests } from "./pending-request.ts";

import type { Sessions } from "#/shared/auth/sessions.ts";
import type { Database } from "#/shared/db/schema.ts";
import type { Clock } from "#/shared/time.ts";
import type { Kysely } from "kysely";

const log = logger.child({ module: "connected-apps" });

const MAX_TOKEN_REQUEST_BYTES = 16 * 1024;
/** All of it has to fit into one cookie, which browsers limit to 4 kB. */
const MAX_AUTHORIZE_QUERY_LENGTH = 2500;

const AuthorizeQuery = z.object({
  response_type: z.literal("code"),
  client_id: z.string().min(1),
  redirect_uri: z.string().min(1),
  // A SHA-256 in base64url.
  code_challenge: z.string().regex(/^[\w-]{43}$/u),
  code_challenge_method: z.literal("S256"),
  state: z.string().optional(),
  resource: z.string().optional(),
});

const TokenRequest = z.discriminatedUnion("grant_type", [
  z.object({
    grant_type: z.literal("authorization_code"),
    client_id: z.string(),
    code: z.string(),
    redirect_uri: z.string(),
    code_verifier: z.string(),
    resource: z.string().optional(),
  }),
  z.object({
    grant_type: z.literal("refresh_token"),
    client_id: z.string(),
    refresh_token: z.string(),
    resource: z.string().optional(),
  }),
]);

export type OAuthDependencies = {
  db: Kysely<Database>;
  sessions: Sessions;
  publicUrl: string;
  now: Clock;
};

/**
 * What apps talk to until they have a token: OAuth 2.1 as MCP profiles it. Apps introduce
 * themselves by a Client ID Metadata Document, so there is no registration. The person decides on
 * a page of the web app, which uses `app-routes.ts`.
 */
export function createOAuthRoutes({ db, sessions, publicUrl, now }: OAuthDependencies) {
  const recentRefreshes: RecentRefreshes = new Map();
  const pendingRequests = createPendingRequests(sessions);
  const resource = `${publicUrl}${MCP_PATH}`;
  const resourceMetadata = {
    resource,
    authorization_servers: [publicUrl],
    scopes_supported: [READ_MEETINGS],
    bearer_methods_supported: ["header"],
    resource_name: "Tl;Af",
  };
  const serverMetadata = {
    issuer: publicUrl,
    authorization_endpoint: `${publicUrl}${OAUTH_PATHS.authorize}`,
    token_endpoint: `${publicUrl}${OAUTH_PATHS.token}`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: [READ_MEETINGS],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
  };

  const router = createRouter();
  router.get(OAUTH_PATHS.resourceMetadata, (c) => c.json(resourceMetadata));
  router.get(MCP_METADATA_PATH, (c) => c.json(resourceMetadata));
  router.get(OAUTH_PATHS.serverMetadata, (c) => c.json(serverMetadata));

  // The browser itself comes here. What is wrong with the request only helps the app's developer.
  router.get(OAUTH_PATHS.authorize, (c) => {
    if (new URL(c.req.url).search.length > MAX_AUTHORIZE_QUERY_LENGTH) {
      return c.text("The request is too long", 400);
    }
    const parsed = AuthorizeQuery.safeParse(c.req.query());
    if (!parsed.success) return c.text(z.prettifyError(parsed.error), 400);
    const query = parsed.data;
    if (query.resource != null && query.resource !== resource) {
      return c.text(`This server only gives access to ${resource}`, 400);
    }
    const id = pendingRequests.keep(c, {
      clientId: query.client_id,
      redirectUri: query.redirect_uri,
      state: query.state,
      codeChallenge: query.code_challenge,
    });
    return c.redirect(`${publicUrl}/connect-app/${id}`);
  });

  router.post(
    OAUTH_PATHS.token,
    bodyLimit({
      maxSize: MAX_TOKEN_REQUEST_BYTES,
      onError: (c) => c.json({ error: "invalid_request" }, 413),
    }),
    async (c) => {
      // RFC 6749 §5.1
      c.header("Cache-Control", "no-store");
      try {
        const request = TokenRequest.safeParse(await c.req.parseBody());
        if (!request.success) {
          throw new OAuthError("invalid_request", z.prettifyError(request.error));
        }
        const { data } = request;
        if (data.resource != null && data.resource !== resource) {
          throw new OAuthError("invalid_target", `This server only gives access to ${resource}`);
        }
        const tokens =
          data.grant_type === "refresh_token"
            ? await refreshTokens(db, now(), recentRefreshes, {
                refreshToken: data.refresh_token,
                clientId: data.client_id,
              })
            : await exchangeCode(db, now(), {
                code: data.code,
                clientId: data.client_id,
                redirectUri: data.redirect_uri,
                codeVerifier: data.code_verifier,
              });
        return c.json({
          access_token: tokens.accessToken,
          token_type: "Bearer",
          expires_in: tokens.expiresInSeconds,
          refresh_token: tokens.refreshToken,
          scope: READ_MEETINGS,
        });
      } catch (error) {
        if (!(error instanceof OAuthError)) throw error;
        log.warn({ error: error.error, reason: error.message }, "An app got no token");
        return c.json({ error: error.error, error_description: error.message }, error.status);
      }
    },
  );
  return router;
}
