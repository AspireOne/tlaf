import { OpenAPIHono, z } from "@hono/zod-openapi";

import { AppError } from "#/shared/http/errors.ts";

const MAX_ISSUES = 5;
const PREFLIGHT_ABOVE = 1000;

/** Zod forwards a nested array's issues as function arguments. A long invalid list can
 * overflow the stack before the error hook runs. Check unusually large lists one item at a time. */
export function requestArray<T extends z.ZodType>(item: T) {
  return z.preprocess((input, ctx) => {
    if (Array.isArray(input) && input.length > PREFLIGHT_ABOVE) {
      for (const [index, value] of input.entries()) {
        const result = item.safeParse(value);
        if (!result.success) {
          ctx.addIssue({ code: "custom", path: [index], message: "Invalid entry" });
          return z.NEVER;
        }
      }
    }
    return input;
  }, z.array(item));
}

/** A router whose request validation failures answer like every other error. */
export function createRouter() {
  return new OpenAPIHono({
    defaultHook: (result) => {
      if (!result.success) {
        const issues = result.error.issues.slice(0, MAX_ISSUES);
        throw new AppError("invalid_request", z.prettifyError({ issues }));
      }
    },
  });
}
