import { settings } from "@tlaf/settings";

export type TranscriptSegment = {
  startMs: number;
  endMs: number;
  text: string;
  speaker: string | null;
};

type TimedSegment = TranscriptSegment & {
  /** When each word of `text` starts. Null when unknown. */
  wordStartsMs: number[] | null;
};

export type TranscriptBlock = TranscriptSegment & {
  /** The segments in it, whose words in a row are the words of `text`: between them it is silent, or
   * they overlap. Null when the times of any word are unknown. */
  stretches: { endMs: number; wordStartsMs: number[] }[] | null;
};

const { maxPauseMs, maxParagraphMs } = settings.transcript;

/** Joins consecutive segments of one speaker into paragraphs. */
export function toBlocks(segments: readonly TimedSegment[]): TranscriptBlock[] {
  const blocks: TranscriptBlock[] = [];
  for (const { wordStartsMs, ...segment } of segments) {
    const stretches = wordStartsMs && [{ endMs: segment.endMs, wordStartsMs }];
    const last = blocks.at(-1);
    if (
      last != null &&
      last.speaker === segment.speaker &&
      segment.startMs - last.endMs < maxPauseMs &&
      segment.endMs - last.startMs < maxParagraphMs
    ) {
      last.text += ` ${segment.text}`;
      last.stretches = last.stretches && stretches && [...last.stretches, ...stretches];
      last.endMs = Math.max(last.endMs, segment.endMs);
    } else {
      blocks.push({ ...segment, stretches });
    }
  }
  return blocks;
}
