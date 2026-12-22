import { settings } from "@tlaf/settings";
import { z } from "zod";

import { logger } from "#/shared/logger.ts";

const log = logger.child({ module: "llm" });

const ReplySchema = z.object({
  choices: z
    .array(z.object({ finish_reason: z.string(), message: z.object({ content: z.string() }) }))
    .min(1),
  usage: z.object({ prompt_tokens: z.int(), completion_tokens: z.int() }),
});

export type LlmClient = {
  /** Asks for a JSON object and returns it parsed, not validated. */
  completeJson: (instructions: string, input: string, signal: AbortSignal) => Promise<unknown>;
};

/** DeepSeek's chat API. It has no schema mode, so the instructions describe the JSON. */
export function createLlmClient(apiKey: string): LlmClient {
  const { baseUrl, model, effort, timeoutSeconds } = settings.summary;
  return {
    async completeJson(instructions, input, signal) {
      const response = await fetch(`${baseUrl}/chat/completions`, {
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
      if (!response.ok) {
        const reply = (await response.text()).slice(0, 500);
        throw new Error(`The language model answered ${response.status}: ${reply}`);
      }
      const { choices, usage } = ReplySchema.parse(await response.json());
      const [choice] = choices;
      if (choice?.finish_reason !== "stop") {
        throw new Error(`The language model stopped early: ${choice?.finish_reason ?? "no reply"}`);
      }
      log.info({ model, effort, ...usage }, "Language model replied");
      const json: unknown = JSON.parse(choice.message.content);
      return json;
    },
  };
}
