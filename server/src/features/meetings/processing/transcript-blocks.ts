import { settings } from "@tlaf/settings";

export type TranscriptSegment = {
  startMs: number;
  endMs: number;
  text: string;
  speaker: string | null;
};

export type TranscriptBlock = TranscriptSegment & {
  /** When each word of `text` starts. Null when unknown for any of them. */
  wordStartsMs: number[] | null;
};

const { maxPauseMs, maxParagraphMs } = settings.transcript;

/** Joins consecutive segments of one speaker into paragraphs. */
export function toBlocks(segments: readonly TranscriptBlock[]): TranscriptBlock[] {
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
      last.wordStartsMs = last.wordStartsMs &&
        segment.wordStartsMs && [...last.wordStartsMs, ...segment.wordStartsMs];
      last.endMs = Math.max(last.endMs, segment.endMs);
    } else {
      blocks.push({ ...segment });
    }
  }
  return blocks;
}
