export type TranscriptSegment = {
  startMs: number;
  endMs: number;
  text: string;
  speaker: string | null;
};

export type TranscriptBlock = TranscriptSegment;

/** A pause this long starts a new block even when the same person goes on. */
const MAX_PAUSE_MS = 4000;
/** Long monologues are split, so that a timestamp stays close to what it points at. */
const MAX_BLOCK_MS = 45_000;

/** Joins consecutive segments of one speaker into paragraphs. */
export function toBlocks(segments: readonly TranscriptSegment[]): TranscriptBlock[] {
  const blocks: TranscriptBlock[] = [];
  for (const segment of segments) {
    const last = blocks.at(-1);
    if (
      last != null &&
      last.speaker === segment.speaker &&
      segment.startMs - last.endMs < MAX_PAUSE_MS &&
      segment.endMs - last.startMs < MAX_BLOCK_MS
    ) {
      last.text += ` ${segment.text}`;
      last.endMs = Math.max(last.endMs, segment.endMs);
    } else {
      blocks.push({ ...segment });
    }
  }
  return blocks;
}
