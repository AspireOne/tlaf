import { OpenAPIHono, z } from "@hono/zod-openapi";

import { AppError } from "#/shared/http/errors.ts";

/** A router whose request validation failures answer like every other error. */
export function createRouter() {
  return new OpenAPIHono({
    defaultHook: (result) => {
      if (!result.success) throw new AppError("invalid_request", z.prettifyError(result.error));
    },
  });
}
