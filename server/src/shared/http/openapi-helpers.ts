import { z } from "@hono/zod-openapi";

import { ERROR_CODES, type ErrorCode } from "#/shared/http/errors.ts";

/** The body of every non-2xx response the API documents. */
const ErrorSchema = z
  .object({
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- The keys of a constant.
    code: z.enum(Object.keys(ERROR_CODES) as [ErrorCode, ...ErrorCode[]]),
    message: z.string(),
  })
  .openapi("Error");

/** An OpenAPI response with a JSON body. */
export function jsonResponse<T extends z.ZodType>(schema: T, description: string) {
  return { content: { "application/json": { schema } }, description };
}

/** An OpenAPI request body with JSON content. */
export function jsonBody<T extends z.ZodType>(schema: T) {
  return { content: { "application/json": { schema } }, required: true };
}

/** Every operation can fail; the code says how. */
export const errorResponses = {
  default: jsonResponse(ErrorSchema, "The request failed. `code` says why."),
};

export const noContent = { description: "Done." };

/**
 * A named (`.openapi("Name")`) schema or null. `.nullable()` on a named schema documents it
 * as `allOf` or a bare `$ref`, and generated clients then lose the null.
 */
export function nullable<T extends z.ZodType>(schema: T) {
  return z.union([schema, z.null()]);
}
