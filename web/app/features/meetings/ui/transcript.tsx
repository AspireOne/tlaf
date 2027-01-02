import { cn } from "cn";
import { memo, useEffect, useRef } from "react";

import {
  speakerName,
  speakerTextColor,
  type Speaker,
  type TranscriptBlock,
} from "@/features/meetings/lib/speakers";

import { SpeakerShares } from "./speaker-shares";
import { SpokenText, type Playhead } from "./spoken-text";
import { Timestamp } from "./timestamp";

/** `currentMs` lags behind the sound. This much earlier, a paragraph gets ready for its first word. */
const SOUNDING_SOON_MS = 500;

type TranscriptProps = {
  blocks: readonly TranscriptBlock[];
  speakers: ReadonlyMap<string, Speaker>;
  /** Everybody in the call, also those who said nothing. */
  people: readonly string[];
  /** The block that sounds now, or -1. */
  currentIndex: number;
  /** Null without a recording. */
  playhead: Playhead | null;
  isPlaying: boolean;
  /** Changes when somebody jumps to another moment. */
  jumpCount: number;
  /** Somebody came to read the current block, so it is shown right away. */
  isOpenedAtCurrent: boolean;
  onPlay: ((ms: number) => void) | null;
};

/** The whole transcript. While playing, the current block and word are marked, and
 * the block is kept in view. */
export function Transcript({
  blocks,
  speakers,
  people,
  currentIndex,
  playhead,
  isPlaying,
  jumpCount,
  isOpenedAtCurrent,
  onPlay,
}: TranscriptProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const openedIndex = useRef(isOpenedAtCurrent ? currentIndex : -1);

  useEffect(() => {
    listRef.current?.children[openedIndex.current]?.scrollIntoView({ block: "center" });
  }, []);

  const previous = useRef({ isPlaying, jumpCount });
  const followedIndex = useRef(currentIndex);
  useEffect(() => {
    // Otherwise somebody has just pressed play or jumped, and wants to see where.
    const isPlayingOn = previous.current.isPlaying && previous.current.jumpCount === jumpCount;
    previous.current = { isPlaying, jumpCount };
    if (!isPlaying || currentIndex < 0) return;
    const scroller = scrollerRef.current;
    const items = listRef.current?.children;
    const block = items?.[currentIndex];
    if (scroller == null || !(block instanceof HTMLElement)) return;
    // On phones, the whole page scrolls.
    if (scroller.scrollHeight <= scroller.clientHeight) return;
    if (isSelectingIn(scroller)) return;
    // Who scrolled away to read is left there, until they come back to what is playing.
    const isReaderHere = [block, items?.[followedIndex.current]].some(
      (shown) => shown != null && isInView(shown, scroller),
    );
    if (isPlayingOn && !isReaderHere) return;
    followedIndex.current = currentIndex;
    const top = block.offsetTop - scroller.clientHeight / 3;
    // Gliding helps the eye follow to the next block. After a long skip it would only take time.
    const isNear = Math.abs(top - scroller.scrollTop) <= scroller.clientHeight;
    scroller.scrollTo({ top, behavior: isNear ? "smooth" : "instant" });
  }, [currentIndex, isPlaying, jumpCount]);

  return (
    <div ref={scrollerRef} className="relative min-h-0 flex-1 overflow-y-auto p-2 lg:p-3">
      <SpeakerShares speakers={speakers} people={people} />
      <ol ref={listRef}>
        {blocks.map((block, index) => (
          <Block
            key={`${block.startMs}-${speakerName(block.speaker)}`}
            block={block}
            color={speakers.get(speakerName(block.speaker))?.color}
            // A name repeats only after somebody else spoke.
            showName={index === 0 || blocks[index - 1]?.speaker !== block.speaker}
            isCurrent={index === currentIndex}
            // Several sound at once when people talk over each other.
            playhead={isSounding(block, playhead) ? playhead : null}
            onPlay={onPlay}
          />
        ))}
      </ol>
    </div>
  );
}

function isSounding({ startMs, endMs }: TranscriptBlock, playhead: Playhead | null): boolean {
  if (playhead == null) return false;
  return startMs - SOUNDING_SOON_MS <= playhead.currentMs && playhead.currentMs < endMs;
}

function isInView(element: Element, scroller: Element): boolean {
  const { top, bottom } = element.getBoundingClientRect();
  const view = scroller.getBoundingClientRect();
  return bottom > view.top && top < view.bottom;
}

function isSelectingIn(element: Element): boolean {
  const selection = document.getSelection();
  return selection != null && !selection.isCollapsed && element.contains(selection.anchorNode);
}

const Block = memo(function Block({
  block: { speaker, startMs, text, wordStartsMs },
  color,
  showName,
  isCurrent,
  playhead,
  onPlay,
}: {
  block: TranscriptBlock;
  color: string | undefined;
  showName: boolean;
  isCurrent: boolean;
  playhead: Playhead | null;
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
          <span style={{ color: speakerTextColor(color) }}>{speakerName(speaker)}</span>
        </p>
      )}
      <div className="col-start-1 pt-0.5 text-right">
        <Timestamp ms={startMs} onPlay={onPlay} variant="plain" />
      </div>
      <p className="col-start-2 text-reading text-pretty text-prose">
        {wordStartsMs == null ? (
          text
        ) : (
          <SpokenText text={text} wordStartsMs={wordStartsMs} playhead={playhead} />
        )}
      </p>
    </li>
  );
});
