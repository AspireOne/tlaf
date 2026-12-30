import { createRoute, z } from "@hono/zod-openapi";

import { errorResponses, jsonResponse } from "#/shared/http/openapi-helpers.ts";
import { createRouter } from "#/shared/http/router.ts";

import { summaryInstructionsTemplate } from "./summary-prompt.ts";

import type { Sessions } from "#/shared/auth/sessions.ts";

const getNotesPromptRoute = createRoute({
  method: "get",
  path: "/server/notes-prompt",
  operationId: "getNotesPrompt",
  summary: "What the language model is told when it writes notes.",
  responses: {
    200: jsonResponse(
      z.object({
        /** `{glossary}` and `{noteInstructions}` stand for the preferences of a meeting's owner. */
        prompt: z.string(),
      }),
      "The prompt.",
    ),
    ...errorResponses,
  },
});

export const createNotesPromptRoutes = (sessions: Sessions) =>
  createRouter().openapi(getNotesPromptRoute, async (c) => {
    await sessions.requireUser(c);
    return c.json({ prompt: summaryInstructionsTemplate() }, 200);
  });
