import { settings } from "@tlaf/settings";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, test } from "vitest";

import { createLlmClient } from "./llm-client.ts";
import { ServiceUnavailableError } from "./service-unavailable.ts";

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterAll(() => server.close());
afterEach(() => server.resetHandlers());

function answerWith(finishReason: string, content: string) {
  server.use(
    http.post(`${settings.summary.baseUrl}/chat/completions`, () =>
      HttpResponse.json({
        choices: [{ finish_reason: finishReason, message: { content } }],
        usage: { prompt_tokens: 1, completion_tokens: 1 },
      }),
    ),
  );
}

const ask = () =>
  createLlmClient("key").completeJson(
    settings.summary.models[0],
    "",
    "",
    new AbortController().signal,
  );

test("returns the JSON the model wrote", async () => {
  answerWith("stop", '{"title":"Porada"}');

  expect(await ask()).toEqual({ title: "Porada" });
});

test.each([401, 402, 429, 503])("status %d means that the job should wait", async (status) => {
  server.use(
    http.post(`${settings.summary.baseUrl}/chat/completions`, () =>
      HttpResponse.text("No", { status }),
    ),
  );
  await expect(ask()).rejects.toThrow(ServiceUnavailableError);
});

test("an overload in the middle of a reply means that the job should wait", async () => {
  answerWith("insufficient_system_resource", "");

  await expect(ask()).rejects.toThrow(ServiceUnavailableError);
});

test("no network means that the job should wait", async () => {
  server.use(http.post(`${settings.summary.baseUrl}/chat/completions`, () => HttpResponse.error()));
  await expect(ask()).rejects.toThrow(ServiceUnavailableError);
});

test("a reply cut short is an error, even when it happens to be valid JSON", async () => {
  answerWith("length", "{}");

  await expect(ask()).rejects.toThrow("stopped early: length");
});
