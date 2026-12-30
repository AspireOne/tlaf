import { serveStatic } from "@hono/node-server/serve-static";
import { OpenAPIHono } from "@hono/zod-openapi";
import { settings } from "@tlaf/settings";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";

import { createAccountsRoutes } from "#/features/accounts/accounts-routes.ts";
import { createSignInRoutes } from "#/features/accounts/sign-in-routes.ts";
import { createAdministrationRoutes } from "#/features/administration/administration-routes.ts";
import { createAppRoutes } from "#/features/connected-apps/app-routes.ts";
import { createMcpRoutes } from "#/features/connected-apps/mcp/mcp-routes.ts";
import { createOAuthRoutes } from "#/features/connected-apps/oauth/oauth-routes.ts";
import { createHealthRoutes } from "#/features/health/health-routes.ts";
import { listActionItems } from "#/features/meetings/library/action-items.ts";
import { findMeetings } from "#/features/meetings/library/find-meetings.ts";
import { createMeetingRoutes } from "#/features/meetings/library/meeting-routes.ts";
import {
  readMeetingContent,
  requireReadableMeeting,
  requireSharedMeeting,
} from "#/features/meetings/library/meeting-store.ts";
import { searchTranscripts } from "#/features/meetings/library/search-transcripts.ts";
import { createNotesPromptRoutes } from "#/features/meetings/processing/notes-prompt-routes.ts";
import { createRecordingRoutes } from "#/features/meetings/recording/recording-routes.ts";
import { createSessions } from "#/shared/auth/sessions.ts";
import { AppError, ERROR_CODES } from "#/shared/http/errors.ts";
import { logger } from "#/shared/logger.ts";

import type { GoogleClient } from "#/features/accounts/google-client.ts";
import type { ServiceChecks } from "#/features/administration/service-checks.ts";
import type { MeetingLibrary } from "#/features/connected-apps/mcp/meeting-library.ts";
import type { FetchClientMetadata } from "#/features/connected-apps/oauth/oauth-client.ts";
import type { AudioFiles } from "#/features/meetings/audio-files.ts";
import type { Operator } from "#/shared/config.ts";
import type { Database } from "#/shared/db/schema.ts";
import type { ReadDiskSpace } from "#/shared/disk-space.ts";
import type { Clock } from "#/shared/time.ts";
import type { ErrorHandler, MiddlewareHandler } from "hono";
import type { Kysely } from "kysely";

const log = logger.child({ module: "http" });

const API_PREFIX = "/api";
/** Vite puts the hashed bundles here; their names change with their content. */
const WEB_ASSETS_PATH = "/assets/*";
const IMMUTABLE = "public, max-age=31536000, immutable";

/** Everything comes from this server, except people's pictures, which come from Google. Only styles
 * may be inline: the UI components need that. */
const CONTENT_SECURITY_POLICY = {
  defaultSrc: ["'self'"],
  styleSrc: ["'self'", "'unsafe-inline'"],
  imgSrc: ["'self'", "data:", "https://*.googleusercontent.com"],
  fontSrc: ["'self'", "data:"],
  objectSrc: ["'none'"],
  baseUri: ["'none'"],
  frameAncestors: ["'none'"],
};

export const OPENAPI_CONFIG = { openapi: "3.1.0", info: { title: "Tl;Af API", version: "1" } };

export type AppDependencies = {
  db: Kysely<Database>;
  audioFiles: AudioFiles;
  dataDir: string;
  readDiskSpace: ReadDiskSpace;
  serviceChecks: ServiceChecks;
  /** The origin people open the app at, for links and the session cookie. */
  publicUrl: string;
  /** The built web app to serve next to the API; null in development and tests. */
  webDistDir: string | null;
  google: GoogleClient;
  fetchClientMetadata: FetchClientMetadata;
  /** Everybody from this Google Workspace domain may sign in; null for nobody. */
  allowedDomain: string | null;
  /** Whoever has it signs in as the reviewer; null for nobody. */
  reviewerToken: string | null;
  /** Who the privacy policy names; null while nobody is set. */
  operator: Operator | null;
  now: Clock;
};

export function createApp({ webDistDir, ...deps }: AppDependencies) {
  const sessions = createSessions(deps.db, deps.publicUrl, deps.now);
  const app = new OpenAPIHono();
  // Before the routes: middleware registered later does not run for them.
  app.use(secureHeaders({ contentSecurityPolicy: CONTENT_SECURITY_POLICY }));
  app.use(`${API_PREFIX}/*`, logRequest);
  // The body limit keeps what it counts in memory, so it runs only for people with a session, and
  // not for the other methods: no route reads their bodies.
  const requireSession: MiddlewareHandler = async (c, next) => {
    await sessions.requireUser(c);
    await next();
  };
  app.on(["POST", "PUT", "PATCH"], `${API_PREFIX}/*`, requireSession, limitBody);
  app
    .route(API_PREFIX, createHealthRoutes(deps.db))
    .route(API_PREFIX, createSignInRoutes({ ...deps, sessions }))
    .route(API_PREFIX, createAccountsRoutes({ ...deps, sessions }))
    .route(API_PREFIX, createAdministrationRoutes({ ...deps, sessions }))
    .route(API_PREFIX, createNotesPromptRoutes(sessions))
    .route(API_PREFIX, createRecordingRoutes({ ...deps, sessions }))
    .route(API_PREFIX, createMeetingRoutes({ ...deps, sessions }))
    .route(API_PREFIX, createAppRoutes({ ...deps, sessions }))
    .route("/", createOAuthRoutes({ ...deps, sessions }))
    .route("/", createMcpRoutes({ ...deps, library: createMeetingLibrary(deps) }));
  if (webDistDir != null) serveWebApp(app, webDistDir);
  app.onError(handleError);
  return app;
}

/** Lets connected apps read meetings, with the same rules as the web app. */
const createMeetingLibrary = ({
  db,
  publicUrl,
}: Pick<AppDependencies, "db" | "publicUrl">): MeetingLibrary => ({
  findMeetings: (userId, query) => findMeetings(db, publicUrl, userId, query),
  readMeeting: async (userId, meetingId) =>
    readMeetingContent(db, await requireReadableMeeting(db, userId, meetingId)),
  readSharedMeeting: async (userId, shareToken) =>
    readMeetingContent(db, await requireSharedMeeting(db, shareToken, userId)),
  searchTranscripts: (userId, words) => searchTranscripts(db, userId, { words }),
  listTasks: (userId, done) => listActionItems(db, userId, done),
});

/** A request's path for the log. Whoever has the token of a shared meeting can open it. */
const pathToLog = (path: string) => path.replace(/(?<=\/shared\/)[^/]+/u, "***");

/** Changes are info and refusals warn. Reads and the recorder's steady uploads are debug. */
const logRequest: MiddlewareHandler = async (c, next) => {
  const startedAt = performance.now();
  await next();
  const { method } = c.req;
  const path = pathToLog(c.req.path);
  const { status } = c.res;
  const context = { method, path, status, ms: Math.round(performance.now() - startedAt) };
  // `handleError` has logged a crash with its error.
  if (status === ERROR_CODES.internal) return;
  if (status >= 400) log.warn(context, "Request refused");
  else if (method === "GET" || path.startsWith(`${API_PREFIX}/takes/`))
    log.debug(context, "Request");
  else log.info(context, "Request");
};

const limitBody = bodyLimit({
  maxSize: settings.recording.maxChunkBytes,
  onError: () => {
    throw new AppError("invalid_request", "The request is too large");
  },
});

/**
 * Serves the built web app from the same origin as the API, so it needs no CORS. Paths that are
 * not files get `index.html`: the app routes them itself. API paths never do, so an unknown
 * endpoint stays a 404.
 */
function serveWebApp(app: OpenAPIHono, root: string) {
  app
    .use(
      WEB_ASSETS_PATH,
      serveStatic({ root, onFound: (_path, c) => c.header("Cache-Control", IMMUTABLE) }),
    )
    .use("*", serveStatic({ root }))
    .get("*", async (c, next) => {
      if (c.req.path.startsWith(`${API_PREFIX}/`)) return next();
      return serveStatic({ root, path: "index.html" })(c, next);
    });
}

const handleError: ErrorHandler = (error, c) => {
  if (error instanceof AppError) {
    return c.json({ code: error.code, message: error.message }, ERROR_CODES[error.code]);
  }
  // Hono's own errors, such as a malformed JSON body.
  if (error instanceof HTTPException) {
    return c.json({ code: "invalid_request", message: error.message }, error.status);
  }
  const { method, path } = c.req;
  log.error({ err: error, method, path: pathToLog(path) }, "Unhandled request error");
  return c.json({ code: "internal", message: "Internal server error" }, 500);
};
