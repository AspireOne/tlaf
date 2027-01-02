import { cn } from "cn";
import { useEffect, useState } from "react";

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
  wordStartsMs,
  playhead,
}: {
  text: string;
  wordStartsMs: readonly number[];
  /** Null while the paragraph does not sound. */
  playhead: Playhead | null;
}) {
  const currentWord = useCurrentWord(wordStartsMs, playhead);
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
          index / 2 === currentWord && "-mx-0.5 bg-primary px-0.5 text-primary-foreground",
        )}
      >
        {part}
      </span>
    ),
  );
}

/** The index of the last word that has started, or -1. */
function useCurrentWord(wordStartsMs: readonly number[], playhead: Playhead | null): number {
  const [currentWord, setCurrentWord] = useState(-1);
  const { readMs, currentMs, isPlaying = false } = playhead ?? {};
  useEffect(() => {
    if (readMs == null) return;
    let frame = 0;
    const follow = () => {
      const ms = readMs();
      setCurrentWord(wordStartsMs.findLastIndex((startMs) => startMs <= ms));
      if (isPlaying) frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [wordStartsMs, readMs, currentMs, isPlaying]);
  return playhead == null ? -1 : currentWord;
}
