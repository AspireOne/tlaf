import { cn } from "cn";
import { useEffect, useState } from "react";

import type { TranscriptBlock } from "@/features/meetings/lib/speakers";

type Stretches = NonNullable<TranscriptBlock["stretches"]>;

export type Playhead = {
  /** The moment playback is at, to the millisecond. */
  readMs: () => number;
  /** Where it was when React last heard of it, which is also how a jump gets here. */
  currentMs: number;
  isPlaying: boolean;
};

/** A paragraph of the transcript that marks the word being said. */
export function SpokenText({
  text,
  stretches,
  playhead,
}: {
  text: string;
  stretches: Stretches;
  /** Null while the paragraph does not sound. */
  playhead: Playhead | null;
}) {
  const currentWord = useCurrentWord(stretches, playhead);
  // Every word has an element all the time: replacing them would undo what somebody has selected.
  return text.split(/(\s+)/u).map((part, index) =>
    index % 2 === 1 ? (
      part
    ) : (
      <span
        // oxlint-disable-next-line react/no-array-index-key -- The words never change places.
        key={index}
        role={index / 2 === currentWord ? "mark" : undefined}
        className={cn(
          "rounded-sm",
          // The margin takes back what the padding adds, so that no other word moves.
          index / 2 === currentWord && "-mx-0.5 bg-link/20 px-0.5",
        )}
      >
        {part}
      </span>
    ),
  );
}

/** The index of the word that sounds at this moment, or -1 in silence. */
function findCurrentWord(stretches: Stretches, ms: number): number {
  let wordsBefore = 0;
  for (const { endMs, wordStartsMs } of stretches) {
    const word = wordStartsMs.findLastIndex((startMs) => startMs <= ms);
    if (word >= 0 && ms < endMs) return wordsBefore + word;
    wordsBefore += wordStartsMs.length;
  }
  return -1;
}

/** `findCurrentWord`, kept up with the sound. */
function useCurrentWord(stretches: Stretches, playhead: Playhead | null): number {
  const [currentWord, setCurrentWord] = useState(-1);
  const { readMs, currentMs, isPlaying = false } = playhead ?? {};
  useEffect(() => {
    if (readMs == null) return;
    let frame = 0;
    const follow = () => {
      setCurrentWord(findCurrentWord(stretches, readMs()));
      if (isPlaying) frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [stretches, readMs, currentMs, isPlaying]);
  return playhead == null ? -1 : currentWord;
}
