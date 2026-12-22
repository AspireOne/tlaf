import { setupServer } from "msw/node";
import { createOpenApiHttp } from "openapi-msw";

import type { paths } from "@generated/api/schema";

/** MSW handlers typed against the server's OpenAPI contract. */
export const http = createOpenApiHttp<paths>();

/** Intercepts network requests in tests. Tests add handlers with `apiMockServer.use(...)`. */
export const apiMockServer = setupServer();
