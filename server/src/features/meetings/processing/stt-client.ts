import { setTimeout as sleep } from "node:timers/promises";

import { settings } from "@tlaf/settings";
import { z } from "zod";

import { logger } from "#/shared/logger.ts";

import { ServiceUnavailableError } from "./service-unavailable.ts";

import type { TranscriptionModel } from "#/shared/db/server-settings.ts";

const log = logger.child({ module: "stt" });

const { transcription } = settings;

const ResultSchema = z.object({
  segments: z.array(
    z.object({
      startMs: z.int(),
      endMs: z.int(),
      text: z.string(),
      /** One per word. Null when the model does not tell. */
      wordStartsMs: z.array(z.int()).nullable(),
    }),
  ),
  /** Everything before this is done. Later speech was still going on when the audio ended. */
  consumedMs: z.int(),
});

type Transcription = z.infer<typeof ResultSchema>;

export type SttClient = {
  /**
   * Transcribes one channel's audio. Times count from its start. With `isFinal`, nothing follows
   * the audio, so speech at its very end is complete.
   */
  transcribe: (
    model: TranscriptionModel,
    pcm: Int16Array,
    options: { isFinal: boolean; signal: AbortSignal },
  ) => Promise<Transcription>;
};

/** Talks to the speech worker (`stt/`). It keeps no state and gets every setting per request. */
export function createSttClient(baseUrl: string): SttClient {
  return {
    async transcribe(model, pcm, { isFinal, signal }) {
      const url = new URL("/transcribe", baseUrl);
      url.search = new URLSearchParams({
        isFinal: String(isFinal),
        model: model.model,
        modelRepository: model.repository,
        modelRevision: model.revision,
        quantization: model.quantization,
        language: transcription.language,
        joinGapMs: String(transcription.joinGapMs),
        maxSegmentMs: String(transcription.maxSegmentSeconds * 1000),
        minSpeechMs: String(transcription.minSpeechMs),
        vadThreshold: String(transcription.vadThreshold),
      }).toString();
      const request = fetch(url, {
        method: "POST",
        headers: { "content-type": "application/octet-stream" },
        body: new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength).slice(),
        signal: AbortSignal.any([signal, AbortSignal.timeout(transcription.timeoutSeconds * 1000)]),
      });
      const response = await request.catch((error: unknown) => {
        if (!isUnreachable(error)) throw error;
        throw new ServiceUnavailableError("The speech worker is not running", { cause: error });
      });
      if (!response.ok) {
        const reply = (await response.text()).slice(0, 500);
        const message = `The speech worker answered ${response.status}: ${reply}`;
        // These come from a proxy in front of a worker that is not running.
        const isUnavailable = [502, 503, 504].includes(response.status);
        throw isUnavailable ? new ServiceUnavailableError(message) : new Error(message);
      }
      return ResultSchema.parse(await response.json());
    },
  };
}

const NOT_CONNECTED = new Set([
  ...["ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH", "ENOTFOUND", "EAI_AGAIN"],
  "UND_ERR_CONNECT_TIMEOUT",
]);

/**
 * Whether no connection was made. One that broke later is a failed attempt: audio that crashes the
 * worker must not be tried forever.
 */
function isUnreachable(error: unknown): boolean {
  if (!(error instanceof Error) || !(error.cause instanceof Error) || !("code" in error.cause)) {
    return false;
  }
  return NOT_CONNECTED.has(String(error.cause.code));
}

const WARM_UP_RETRY_MS = 5000;

/**
 * Loads the speech model, which a new machine first downloads, so that the first meeting does
 * not wait for it. Keeps trying while the worker does not answer: it may start later than the
 * server. A model that does not load is left to the meetings that need it.
 */
export async function warmUp(stt: SttClient, model: TranscriptionModel): Promise<void> {
  const silence = new Int16Array(settings.recording.sampleRate);
  for (;;) {
    try {
      await stt.transcribe(model, silence, {
        isFinal: true,
        signal: new AbortController().signal,
      });
      log.info("The speech model is ready");
      return;
    } catch (error) {
      if (!(error instanceof ServiceUnavailableError)) {
        log.error({ err: error, model: model.id }, "The speech model could not be loaded");
        return;
      }
      log.warn({ err: error }, "The speech worker is not ready yet");
      await sleep(WARM_UP_RETRY_MS);
    }
  }
}
