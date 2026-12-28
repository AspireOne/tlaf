import { settings } from "@tlaf/settings";
import { z } from "zod";

import { logger } from "#/shared/logger.ts";

import { ServiceUnavailableError } from "./service-unavailable.ts";

import type { NotesModel } from "#/shared/db/server-settings.ts";

const log = logger.child({ module: "llm" });

const ReplySchema = z.object({
  choices: z
    .array(z.object({ finish_reason: z.string(), message: z.object({ content: z.string() }) }))
    .min(1),
  usage: z.object({ prompt_tokens: z.int(), completion_tokens: z.int() }),
});

export type LlmClient = {
  /** Asks for a JSON object and returns it parsed, not validated. */
  completeJson: (
    model: NotesModel,
    instructions: string,
    input: string,
    signal: AbortSignal,
  ) => Promise<unknown>;
};

/** DeepSeek's chat API. It has no schema mode, so the instructions describe the JSON. */
export function createLlmClient(apiKey: string): LlmClient {
  const { baseUrl, timeoutSeconds } = settings.summary;
  return {
    async completeJson({ model, effort }, instructions, input, signal) {
      const request = fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          reasoning_effort: effort,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: instructions },
            { role: "user", content: input },
          ],
        }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutSeconds * 1000)]),
      });
      const response = await request.catch((error: unknown) => {
        // `fetch` throws a TypeError when the network fails, and another error on a timeout.
        if (!(error instanceof TypeError)) throw error;
        throw new ServiceUnavailableError("The language model was not reached", { cause: error });
      });
      if (!response.ok) {
        const reply = (await response.text()).slice(0, 500);
        const message = `The language model answered ${response.status}: ${reply}`;
        // Overloaded, out of order, out of credit or with a wrong key: nothing about this meeting.
        const isUnavailable =
          response.status >= 500 || [401, 402, 403, 429].includes(response.status);
        throw isUnavailable ? new ServiceUnavailableError(message) : new Error(message);
      }
      const { choices, usage } = ReplySchema.parse(await response.json());
      const [choice] = choices;
      // An overload can also come up while the model is already writing.
      if (choice?.finish_reason === "insufficient_system_resource") {
        throw new ServiceUnavailableError("The language model ran out of resources");
      }
      if (choice?.finish_reason !== "stop") {
        throw new Error(`The language model stopped early: ${choice?.finish_reason ?? "no reply"}`);
      }
      log.info({ model, effort, ...usage }, "Language model replied");
      const json: unknown = JSON.parse(choice.message.content);
      return json;
    },
  };
}
