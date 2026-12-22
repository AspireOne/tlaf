/** Runs on the audio thread, where a busy page cannot make it miss sound. */
const PROCESSOR_NAME = "tlaf-capture";
const BLOCK_SAMPLES = 1024;

/** `process` gets 128 samples at a time; larger blocks save messages. */
const SOURCE = `
registerProcessor("${PROCESSOR_NAME}", class extends AudioWorkletProcessor {
  block = new Float32Array(${BLOCK_SAMPLES});
  filled = 0;
  process([input]) {
    const samples = input[0];
    // A source that is gone sends nothing; silence keeps the clock going.
    if (samples) this.block.set(samples, this.filled);
    this.filled += 128;
    if (this.filled === ${BLOCK_SAMPLES}) {
      const end = currentFrame + 128;
      this.port.postMessage({ start: end - ${BLOCK_SAMPLES}, samples: this.block }, [this.block.buffer]);
      this.block = new Float32Array(${BLOCK_SAMPLES});
      this.filled = 0;
    }
    return true;
  }
});`;

/** Samples of one input. `start` counts samples of the audio context's clock. */
export type CaptureBlock = { start: number; samples: Float32Array };

export async function loadCaptureWorklet(context: AudioContext): Promise<void> {
  const url = URL.createObjectURL(new Blob([SOURCE], { type: "text/javascript" }));
  try {
    await context.audioWorklet.addModule(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function createCaptureNode(
  context: AudioContext,
  onBlock: (block: CaptureBlock) => void,
): AudioWorkletNode {
  const node = new AudioWorkletNode(context, PROCESSOR_NAME, {
    numberOfOutputs: 0,
    channelCount: 1,
    channelCountMode: "explicit",
  });
  node.port.addEventListener("message", ({ data }: MessageEvent<CaptureBlock>) => onBlock(data));
  node.port.start();
  return node;
}
