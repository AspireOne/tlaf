import { settings } from "@tlaf/settings";

/** Chunks of one open channel follow each other exactly; a real pause is at least this long. */
const PAUSE_MS = 150;
/** The recorder may hold this much of a channel's sound before it sends it. */
const UNSENT_MS = settings.recording.uploadEverySeconds * 1000;
const MAX_SLICE_MS = settings.transcription.maxSliceSeconds * 1000;

type Span = { startMs: number; endMs: number };

export type Slice<Chunk extends Span> = Span & {
  chunks: Chunk[];
  /** A pause follows, so speech at the end of the slice is complete. */
  isFinal: boolean;
  /** More of the same speech follows and is ready to transcribe. */
  isCut: boolean;
};

/**
 * The next audio of one channel to transcribe: from where the last slice ended to the next
 * pause, at most `maxSliceSeconds`.
 *
 * `chunks` are the channel's, by time. `heardUntilMs` is how far the recorder has reported, and
 * null once the meeting has ended.
 */
export function nextSlice<Chunk extends Span>(
  chunks: readonly Chunk[],
  transcribedUntilMs: number,
  heardUntilMs: number | null,
): Slice<Chunk> | null {
  const pending = chunks.filter((chunk) => chunk.endMs > transcribedUntilMs);
  const [first] = pending;
  if (first == null) return null;

  const run = [first];
  let endMs = first.endMs;
  for (const chunk of pending.slice(1)) {
    if (chunk.startMs - endMs > PAUSE_MS) break;
    run.push(chunk);
    endMs = Math.max(endMs, chunk.endMs);
  }
  const isComplete =
    run.length < pending.length ||
    heardUntilMs == null ||
    heardUntilMs - endMs > UNSENT_MS + PAUSE_MS;

  const startMs = Math.max(first.startMs, transcribedUntilMs);
  const limitMs = startMs + MAX_SLICE_MS;
  if (endMs <= limitMs) {
    return { chunks: run, startMs, endMs, isFinal: isComplete, isCut: false };
  }
  return {
    chunks: run.filter((chunk) => chunk.startMs < limitMs),
    startMs,
    endMs: limitMs,
    isFinal: false,
    isCut: true,
  };
}
