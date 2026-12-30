import {
  createMcpHandler,
  isCallToolResult,
  isJSONRPCErrorResponse,
  isJSONRPCRequest,
  isJSONRPCResultResponse,
} from "@modelcontextprotocol/server";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";

import { MCP_METADATA_PATH, MCP_PATH, READ_MEETINGS } from "#/features/connected-apps/endpoints.ts";
import { findTokenOwner } from "#/features/connected-apps/oauth/oauth-store.ts";
import { logger } from "#/shared/logger.ts";

import { createMcpServer } from "./mcp-server.ts";

import type { Database } from "#/shared/db/schema.ts";
import type { Clock } from "#/shared/time.ts";
import type { MeetingLibrary } from "./meeting-library.ts";
import type { Kysely } from "kysely";

const log = logger.child({ module: "mcp" });

const MAX_REQUEST_BYTES = 256 * 1024;
const BEARER = /^Bearer ([\w-]+)$/iu;

export type McpDependencies = {
  db: Kysely<Database>;
  library: MeetingLibrary;
  publicUrl: string;
  now: Clock;
};

/**
 * Serves the tools over Streamable HTTP. Nothing is kept between requests: each gets a server of
 * its own, for the person whose token it brings. The SDK also serves clients of the 2025 protocol.
 */
export function createMcpRoutes({ db, library, publicUrl, now }: McpDependencies) {
  // Leads an app without a token to where it gets one (RFC 9728 §5.1).
  const challenge = `Bearer resource_metadata="${publicUrl}${MCP_METADATA_PATH}", scope="${READ_MEETINGS}"`;

  const router = new Hono<{ Variables: { userId: number } }>();
  router.use(MCP_PATH, async (c, next) => {
    const token = BEARER.exec(c.req.header("authorization") ?? "")?.[1];
    const userId = token == null ? null : await findTokenOwner(db, now(), token);
    if (userId == null) {
      const error = token == null ? "" : ', error="invalid_token"';
      return c.json({ message: "Connect to Tl;Af first" }, 401, {
        "WWW-Authenticate": `${challenge}${error}`,
      });
    }
    c.set("userId", userId);
    return next();
  });
  // The limit keeps what it counts in memory, so it only runs for those with a token.
  router.use(
    MCP_PATH,
    bodyLimit({
      maxSize: MAX_REQUEST_BYTES,
      onError: (c) => c.json({ message: "The request is too large" }, 413),
    }),
  );
  router.all(MCP_PATH, async (c) => {
    const userId = c.get("userId");
    const handler = createMcpHandler(() => createMcpServer({ library, publicUrl, userId }), {
      onerror: (error) => log.warn({ err: error, userId }, "MCP request rejected"),
    });
    const startedAt = performance.now();
    const calls = await toolCallsIn(c.req.raw);
    const response = await handler.fetch(c.req.raw);
    if (calls.size > 0) void logToolCalls({ userId, calls, startedAt }, response.clone());
    return response;
  });
  return router;
}

/** Enough of an error to see why a call failed. */
const LOGGED_ERROR_LENGTH = 500;

/** The tool calls in a request, by JSON-RPC id. Reads a copy, so the request stays unread. */
async function toolCallsIn(request: Request): Promise<Map<unknown, string>> {
  const calls = new Map<unknown, string>();
  if (request.method !== "POST") return calls;
  // A body that is not JSON is left for the handler to refuse.
  const body: unknown = await request
    .clone()
    .json()
    .catch(() => undefined);
  for (const message of Array.isArray(body) ? body : [body]) {
    if (isJSONRPCRequest(message) && message.method === "tools/call") {
      const name = message.params?.["name"];
      calls.set(message.id, typeof name === "string" ? name : "(unnamed)");
    }
  }
  return calls;
}

/**
 * Logs every tool call with its result. The SDK answers errors itself, input that fails a
 * tool's schema included, so only the replies show every outcome. A call without a reply, for
 * example because the client hung up first, may still have run.
 */
async function logToolCalls(
  { userId, calls, startedAt }: { userId: number; calls: Map<unknown, string>; startedAt: number },
  response: Response,
) {
  const replies = await repliesIn(response);
  const ms = Math.round(performance.now() - startedAt);
  for (const reply of replies) {
    if (!isJSONRPCResultResponse(reply) && !isJSONRPCErrorResponse(reply)) continue;
    const tool = calls.get(reply.id);
    if (tool == null) continue;
    calls.delete(reply.id);
    if (isJSONRPCErrorResponse(reply)) {
      log.warn({ userId, tool, ms, error: reply.error }, "Tool call failed");
    } else if (isCallToolResult(reply.result) && reply.result.isError === true) {
      const error = reply.result.content
        .map((part) => (part.type === "text" ? part.text : ""))
        .join(" ");
      log.warn(
        { userId, tool, ms, error: error.slice(0, LOGGED_ERROR_LENGTH) },
        "Tool call refused",
      );
    } else {
      log.info({ userId, tool, ms }, "Tool call");
    }
  }
  for (const tool of calls.values()) log.warn({ userId, tool, ms }, "Tool call got no reply");
}

/** The messages of a reply: one JSON body or, for a 2025-era client, a server-sent event stream. */
async function repliesIn(response: Response): Promise<unknown[]> {
  try {
    const text = await response.text();
    if (response.headers.get("content-type")?.startsWith("text/event-stream")) {
      return text
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => JSON.parse(line.slice("data:".length)) as unknown);
    }
    return [JSON.parse(text) as unknown].flat();
  } catch (error) {
    log.warn({ err: error }, "Could not read a tool call's reply to log it");
    return [];
  }
}
