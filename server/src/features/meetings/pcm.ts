import { settings } from "@tlaf/settings";

const { sampleRate } = settings.recording;

export const BYTES_PER_SAMPLE = 2;
const SAMPLE_MIN = -32_768;
const SAMPLE_MAX = 32_767;

const msToSamples = (ms: number) => Math.round((ms * sampleRate) / 1000);
export const samplesToMs = (samples: number) => Math.round((samples * 1000) / sampleRate);

/** The samples of a stretch of time in which several pieces of audio may sound at once. */
export function createWindow(startMs: number, endMs: number) {
  const sums = new Int32Array(msToSamples(endMs - startMs));

  return {
    /** Adds the part of `pcm` that falls into the window. */
    add(pcm: Int16Array, pcmStartMs: number) {
      const offset = msToSamples(pcmStartMs - startMs);
      const from = Math.max(0, -offset);
      const to = Math.min(pcm.length, sums.length - offset);
      for (let i = from; i < to; i++) {
        const target = i + offset;
        sums[target] = (sums[target] ?? 0) + (pcm[i] ?? 0);
      }
    },
    toPcm(): Int16Array {
      return Int16Array.from(sums, (sum) => Math.max(SAMPLE_MIN, Math.min(SAMPLE_MAX, sum)));
    },
  };
}
