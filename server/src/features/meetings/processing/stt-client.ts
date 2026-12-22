import { settings } from "@tlaf/settings";
import { z } from "zod";

const { transcription } = settings;

const ResultSchema = z.object({
  segments: z.array(z.object({ startMs: z.int(), endMs: z.int(), text: z.string() })),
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
    pcm: Int16Array,
    options: { isFinal: boolean; signal: AbortSignal },
  ) => Promise<Transcription>;
};

/** Talks to the speech worker (`stt/`). It keeps no state and gets every setting per request. */
export function createSttClient(baseUrl: string): SttClient {
  return {
    async transcribe(pcm, { isFinal, signal }) {
      const url = new URL("/transcribe", baseUrl);
      url.search = new URLSearchParams({
        isFinal: String(isFinal),
        model: transcription.model,
        modelRepository: transcription.modelRepository,
        modelRevision: transcription.modelRevision,
        quantization: transcription.quantization,
        language: transcription.language,
        joinGapMs: String(transcription.joinGapMs),
        maxSegmentMs: String(transcription.maxSegmentSeconds * 1000),
        minSpeechMs: String(transcription.minSpeechMs),
        vadThreshold: String(transcription.vadThreshold),
      }).toString();
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/octet-stream" },
        body: new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength).slice(),
        signal,
      });
      if (!response.ok) {
        const reply = (await response.text()).slice(0, 500);
        throw new Error(`The speech worker answered ${response.status}: ${reply}`);
      }
      return ResultSchema.parse(await response.json());
    },
  };
}
