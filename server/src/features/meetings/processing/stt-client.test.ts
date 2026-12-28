import { createServer } from "node:http";

import { settings } from "@tlaf/settings";
import { expect, onTestFinished, test, vi } from "vitest";

import { ServiceUnavailableError } from "./service-unavailable.ts";
import { createSttClient, warmUp } from "./stt-client.ts";

import type { AddressInfo } from "node:net";

const transcribe = (url: string) =>
  createSttClient(url).transcribe(settings.transcription.models[0], new Int16Array(16), {
    isFinal: true,
    signal: new AbortController().signal,
  });

/** A worker that accepts the audio and then crashes. Returns its address. */
async function startCrashingWorker() {
  const server = createServer((request) => request.socket.destroy());
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  onTestFinished(() => void server.close());
  return { server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

test("waits for a worker that is not running, but not for audio that crashes it", async () => {
  const { server, url } = await startCrashingWorker();
  await expect(transcribe(url)).rejects.not.toThrow(ServiceUnavailableError);

  await new Promise((resolve) => server.close(resolve));
  await expect(transcribe(url)).rejects.toThrow(ServiceUnavailableError);
});

test("a proxy without a worker behind it means waiting, the worker's own error does not", async () => {
  const answer = (status: number) =>
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("", { status }));
  onTestFinished(() => void vi.restoreAllMocks());

  answer(503);
  await expect(transcribe("http://stt.test")).rejects.toThrow(ServiceUnavailableError);
  answer(500);
  await expect(transcribe("http://stt.test")).rejects.not.toThrow(ServiceUnavailableError);
});

test("waits for a machine that does not even refuse the connection", async () => {
  const cause = Object.assign(new Error("Timeout"), { code: "UND_ERR_CONNECT_TIMEOUT" });
  const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("", { cause }));
  onTestFinished(() => fetch.mockRestore());

  await expect(transcribe("http://stt.test")).rejects.toThrow(ServiceUnavailableError);
});

test("a model that does not load is not asked for forever, pushing out the one in use", async () => {
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(() => Promise.resolve(new Response("", { status: 500 })));
  onTestFinished(() => fetch.mockRestore());

  await warmUp(createSttClient("http://stt.test"), settings.transcription.models[0]);

  expect(fetch).toHaveBeenCalledOnce();
});
