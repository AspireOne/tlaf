import { cn } from "cn";
import { SquareCheckIcon, SquareIcon } from "lucide-react";
import { memo, useState, type PointerEvent } from "react";

import { findCurrentBlock } from "@/features/meetings/lib/current-block";
import { findNearest } from "@/features/meetings/lib/highlights";
import { speakerName, type Speaker, type TranscriptBlock } from "@/features/meetings/lib/speakers";
import { formatTimestamp } from "@/shared/lib/format";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";

import type { Player } from "@/features/meetings/hooks/use-player";
import type { components } from "@generated/api/schema";

type Summary = components["schemas"]["Summary"];

/** How close to a highlight counts as on it. A pixel can be ten seconds of a long meeting. */
const REACH_PX = 6;

const toPercent = (ms: number, durationMs: number) => `${Math.min(100, (ms / durationMs) * 100)}%`;

/**
 * Who spoke when, with a line for every action item. Pointing at it tells what was going on, and a
 * click close to an action item goes exactly to it.
 */
export function PlayerTrack({
  player,
  durationMs,
  transcript,
  speakers,
  summary,
}: {
  player: Player;
  durationMs: number;
  transcript: readonly TranscriptBlock[];
  speakers: ReadonlyMap<string, Speaker>;
  /** Null while there are no notes. */
  summary: Summary | null;
}) {
  const [pointer, setPointer] = useState<{ ms: number; reachMs: number } | null>(null);
  const { currentMs } = player;
  const actionItems = summary?.actionItems ?? [];
  const progress = toPercent(currentMs, durationMs);

  const pointedItem =
    pointer == null ? undefined : findNearest(actionItems, pointer.ms, pointer.reachMs);
  const pointedMs = pointedItem?.atMs ?? pointer?.ms ?? 0;

  function point({ clientX, currentTarget }: PointerEvent<HTMLElement>) {
    const { left, width } = currentTarget.getBoundingClientRect();
    const msPerPx = durationMs / width;
    const ms = Math.min(durationMs, Math.max(0, (clientX - left) * msPerPx));
    setPointer({ ms, reachMs: REACH_PX * msPerPx });
  }

  return (
    <Tooltip
      trackCursorAxis="x"
      disableHoverablePopup
      onOpenChange={(_, details) => {
        // It describes where the pointer is, which the keyboard does not have.
        if (details.reason === "trigger-focus") details.cancel();
      }}
    >
      <TooltipTrigger
        delay={0}
        closeOnClick={false}
        render={<div />}
        onPointerMove={point}
        // Wider than the controls: every pixel is several seconds.
        className="group/track relative -mx-2 h-6 workspace:-mx-2.5"
      >
        <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 overflow-hidden rounded-full bg-foreground/10 ring-ring/50 group-has-focus-visible/track:ring-3">
          <SpeakerSections durationMs={durationMs} transcript={transcript} speakers={speakers} />
          {/* What has been played stands out from what has not. */}
          <div className="absolute inset-y-0 right-0 bg-card/60" style={{ left: progress }} />
        </div>
        {actionItems.map(({ id, atMs, done }) => (
          <span
            key={id}
            aria-hidden
            className={cn(
              "absolute top-1/2 h-3.5 w-0.5 -translate-1/2 rounded-full ring-2 ring-card",
              done ? "bg-muted-foreground" : "bg-foreground",
            )}
            style={{ left: toPercent(atMs, durationMs) }}
          />
        ))}
        {pointer != null && (
          <div
            className="pointer-events-none absolute inset-y-0.5 hidden w-px -translate-x-1/2 bg-foreground/60 group-hover/track:block"
            style={{ left: toPercent(pointedMs, durationMs) }}
          />
        )}
        <div
          className="absolute top-1/2 h-6 w-0.75 -translate-1/2 rounded-full bg-primary ring-3 ring-card dark:bg-white"
          style={{ left: progress }}
        />
        <input
          type="range"
          aria-label="Pozice v nahrávce"
          aria-valuetext={formatTimestamp(currentMs)}
          min={0}
          max={durationMs}
          step={1000}
          value={Math.min(currentMs, durationMs)}
          onChange={(event) => player.seek(event.target.valueAsNumber)}
          // Only once the press ends, so that dragging stays smooth.
          onClick={({ currentTarget }) => {
            const reachMs = (REACH_PX * durationMs) / currentTarget.clientWidth;
            const item = findNearest(actionItems, currentTarget.valueAsNumber, reachMs);
            if (item != null) player.seek(item.atMs);
          }}
          // A press on the thumb does not move it, so a wide one would swallow small jumps.
          className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0 [&::-moz-range-thumb]:w-px [&::-moz-range-thumb]:border-0 [&::-webkit-slider-thumb]:h-full [&::-webkit-slider-thumb]:w-px [&::-webkit-slider-thumb]:appearance-none"
        />
      </TooltipTrigger>
      <TooltipContent className="flex-col items-start gap-1">
        {pointer != null && (
          <Preview
            ms={pointedMs}
            speaker={findSpeaker(transcript, speakers, pointedMs)}
            actionItem={pointedItem}
            point={findNearest(
              summary?.topics.flatMap(({ points }) => points) ?? [],
              pointer.ms,
              pointer.reachMs,
            )}
          />
        )}
      </TooltipContent>
    </Tooltip>
  );
}

/** Undefined while nobody speaks. */
function findSpeaker(
  transcript: readonly TranscriptBlock[],
  speakers: ReadonlyMap<string, Speaker>,
  ms: number,
): Speaker | undefined {
  const block = transcript[findCurrentBlock(transcript, ms)];
  return block == null || block.endMs < ms ? undefined : speakers.get(speakerName(block.speaker));
}

/** What the notes say about a moment: its action item, or else a point of a topic. */
function Preview({
  ms,
  speaker,
  actionItem,
  point,
}: {
  ms: number;
  speaker: Speaker | undefined;
  actionItem: Summary["actionItems"][number] | undefined;
  point: Summary["topics"][number]["points"][number] | undefined;
}) {
  const ActionItemIcon = actionItem?.done === true ? SquareCheckIcon : SquareIcon;
  return (
    <>
      <span className="flex items-center gap-1.5">
        <span className="font-semibold tabular-nums">{formatTimestamp(ms)}</span>
        {speaker != null && (
          <>
            <span className="size-2 rounded-full" style={{ backgroundColor: speaker.color }} />
            {speaker.name}
          </>
        )}
      </span>
      {actionItem != null ? (
        <span className="flex gap-1.5">
          <ActionItemIcon className="mt-0.5 size-3 shrink-0" />
          {actionItem.text}
        </span>
      ) : (
        point != null && <span>{point.text}</span>
      )}
    </>
  );
}

/** Where people talk over each other, whoever began later shows. Memoized: it can hold a thousand pieces, and the playhead moves several times a second. */
const SpeakerSections = memo(function SpeakerSections({
  durationMs,
  transcript,
  speakers,
}: {
  durationMs: number;
  transcript: readonly TranscriptBlock[];
  speakers: ReadonlyMap<string, Speaker>;
}) {
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${durationMs} 1`}
      preserveAspectRatio="none"
      className="absolute inset-0 size-full"
    >
      {transcript.map(({ speaker, startMs, endMs }) => {
        const name = speakerName(speaker);
        return (
          <rect
            key={`${startMs}-${name}`}
            x={startMs}
            width={endMs - startMs}
            height={1}
            style={{ fill: speakers.get(name)?.color }}
          />
        );
      })}
    </svg>
  );
});
