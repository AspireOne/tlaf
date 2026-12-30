export const MCP_PATH = "/mcp";

/** The only thing an app can be allowed to do. */
export const READ_MEETINGS = "meetings:read";

/** Where apps find everything, outside `/api`: they know only the server's address. */
export const OAUTH_PATHS = {
  serverMetadata: "/.well-known/oauth-authorization-server",
  resourceMetadata: "/.well-known/oauth-protected-resource",
  authorize: "/oauth/authorize",
  token: "/oauth/token",
} as const;

/** RFC 9728 §3.1: the metadata of a resource with a path is under that path. */
export const MCP_METADATA_PATH = `${OAUTH_PATHS.resourceMetadata}${MCP_PATH}`;
