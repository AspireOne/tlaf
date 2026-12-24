import { createRoute, z } from "@hono/zod-openapi";
import { sql, type Kysely } from "kysely";

import { jsonResponse } from "#/shared/http/openapi-helpers.ts";
import { createRouter } from "#/shared/http/router.ts";

import type { Database } from "#/shared/db/schema.ts";

const HealthSchema = z
  .object({
    status: z.literal("ok"),
    /** Tells the extension that an address leads to Tl;Af, and not to any other program. */
    app: z.literal("tlaf"),
  })
  .openapi("Health");

const getHealthRoute = createRoute({
  method: "get",
  path: "/health",
  operationId: "getHealth",
  summary: "Reports that the server and its database respond",
  responses: {
    200: jsonResponse(HealthSchema, "The server and its database respond."),
  },
});

export function createHealthRoutes(db: Kysely<Database>) {
  return createRouter().openapi(getHealthRoute, async (c) => {
    // Throws when the database cannot answer, which the app turns into a 500.
    await sql`select 1`.execute(db);
    return c.json({ status: "ok" as const, app: "tlaf" as const }, 200);
  });
}
