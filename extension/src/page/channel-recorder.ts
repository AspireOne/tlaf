import { settings } from "@tlaf/settings";

import type { AudioPiece } from "#/shared/messages.ts";

const { sampleRate, silencePeak, preRollMs, hangoverMs, uploadEverySeconds } = settings.recording;

const PRE_ROLL_SAMPLES = (preRollMs * sampleRate) / 1000;
const HANGOVER_SAMPLES = (hangoverMs * sampleRate) / 1000;
const MAX_PIECE_SAMPLES = uploadEverySeconds * sampleRate;
const FULL_SCALE = 32_767;

/** Consecutive samples. `start` counts samples from the start of the recording. */
type Block = { start: number; samples: Float32Array };

/**
 * Turns one channel's endless stream into pieces to upload, leaving silence out. The channel
 * opens at the first sound, including the moment before it, and closes after a while of silence.
 */
export function createChannelRecorder(channel: string, emit: (piece: AudioPiece) => void) {
  let isOpen = false;
  let lastSoundEnd = 0;
  /** While closed, the latest silence; while open, what has not been sent. */
  let blocks: Block[] = [];

  function length(): number {
    return blocks.reduce((sum, block) => sum + block.samples.length, 0);
  }

  function send(): void {
    const [first] = blocks;
    if (first == null) return;
    const samples = new Int16Array(length());
    let offset = 0;
    for (const block of blocks) {
      for (const sample of block.samples) {
        samples[offset++] = Math.round(Math.max(-1, Math.min(1, sample)) * FULL_SCALE);
      }
    }
    blocks = [];
    emit({ channel, startMs: Math.round((first.start * 1000) / sampleRate), samples });
  }

  return {
    push(block: Block): void {
      const end = block.start + block.samples.length;
      const last = blocks.at(-1);
      // The audio skipped (a new audio device, a suspended tab): what follows is a new piece.
      if (last != null && last.start + last.samples.length !== block.start) {
        if (isOpen) send();
        blocks = [];
      }
      if (block.samples.some((sample) => Math.abs(sample) > silencePeak)) {
        isOpen = true;
        lastSoundEnd = end;
      }
      blocks.push(block);

      if (!isOpen) {
        while (length() - (blocks[0]?.samples.length ?? 0) >= PRE_ROLL_SAMPLES) blocks.shift();
      } else if (end - lastSoundEnd >= HANGOVER_SAMPLES) {
        isOpen = false;
        send();
      } else if (length() >= MAX_PIECE_SAMPLES) {
        send();
      }
    },

    /** Sends what is left at the end of the recording. */
    finish(): void {
      if (isOpen) send();
    },
  };
}
