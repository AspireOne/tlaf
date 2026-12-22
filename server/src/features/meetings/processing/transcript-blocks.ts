import { settings } from "@tlaf/settings";

export type TranscriptSegment = {
  startMs: number;
  endMs: number;
  text: string;
  speaker: string | null;
};

export type TranscriptBlock = TranscriptSegment;

const { maxPauseMs, maxParagraphMs } = settings.transcript;

/** Joins consecutive segments of one speaker into paragraphs. */
export function toBlocks(segments: readonly TranscriptSegment[]): TranscriptBlock[] {
  const blocks: TranscriptBlock[] = [];
  for (const segment of segments) {
    const last = blocks.at(-1);
    if (
      last != null &&
      last.speaker === segment.speaker &&
      segment.startMs - last.endMs < maxPauseMs &&
      segment.endMs - last.startMs < maxParagraphMs
    ) {
      last.text += ` ${segment.text}`;
      last.endMs = Math.max(last.endMs, segment.endMs);
    } else {
      blocks.push({ ...segment });
    }
  }
  return blocks;
}
