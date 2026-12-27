import { cn } from "cn";
import { memo, useEffect, useRef } from "react";

import { speakerName, type Speaker, type TranscriptBlock } from "@/features/meetings/lib/speakers";

import { Timestamp } from "./timestamp";

type TranscriptProps = {
  blocks: readonly TranscriptBlock[];
  speakers: ReadonlyMap<string, Speaker>;
  /** The block that sounds now, or -1. */
  currentIndex: number;
  isPlaying: boolean;
  /** Somebody came to read the current block, so it is shown right away. */
  isOpenedAtCurrent: boolean;
  onPlay: ((ms: number) => void) | null;
};

/** The whole transcript. While playing, the current block is marked and kept in view. */
export function Transcript({
  blocks,
  speakers,
  currentIndex,
  isPlaying,
  isOpenedAtCurrent,
  onPlay,
}: TranscriptProps) {
  const listRef = useRef<HTMLOListElement>(null);
  const openedIndex = useRef(isOpenedAtCurrent ? currentIndex : -1);

  useEffect(() => {
    listRef.current?.children[openedIndex.current]?.scrollIntoView({ block: "center" });
  }, []);

  useEffect(() => {
    if (!isPlaying || currentIndex < 0) return;
    const list = listRef.current;
    // Follow only a reader who is here: not one selecting text, and not the whole page on phones.
    if (list == null || list.scrollHeight <= list.clientHeight || list.matches(":hover")) return;
    const block = list.children[currentIndex];
    if (!(block instanceof HTMLElement)) return;
    list.scrollTo({ top: block.offsetTop - list.clientHeight / 3, behavior: "smooth" });
  }, [currentIndex, isPlaying]);

  return (
    <ol ref={listRef} className="relative min-h-0 flex-1 overflow-y-auto p-2 lg:p-3">
      {blocks.map((block, index) => (
        <Block
          key={`${block.startMs}-${speakerName(block.speaker)}`}
          block={block}
          color={speakers.get(speakerName(block.speaker))?.color}
          // A name repeats only after somebody else spoke.
          showName={index === 0 || blocks[index - 1]?.speaker !== block.speaker}
          isCurrent={index === currentIndex}
          onPlay={onPlay}
        />
      ))}
    </ol>
  );
}

const Block = memo(function Block({
  block: { speaker, startMs, text },
  color,
  showName,
  isCurrent,
  onPlay,
}: {
  block: TranscriptBlock;
  color: string | undefined;
  showName: boolean;
  isCurrent: boolean;
  onPlay: ((ms: number) => void) | null;
}) {
  return (
    <li
      aria-current={isCurrent || undefined}
      className={cn(
        "grid grid-cols-[3.25rem_1fr] gap-x-2 rounded-lg px-2 py-1.5 transition-colors",
        isCurrent && "bg-link-soft",
      )}
    >
      {showName && (
        <p className="col-start-2 flex items-center gap-2 pt-1.5 pb-0.5 text-sm font-semibold">
          <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: color }} />
          {speakerName(speaker)}
        </p>
      )}
      <div className="col-start-1 pt-0.5 text-right">
        <Timestamp ms={startMs} onPlay={onPlay} variant="plain" />
      </div>
      <p className="col-start-2 leading-relaxed text-pretty">{text}</p>
    </li>
  );
});
