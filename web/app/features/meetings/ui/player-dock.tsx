import { PauseIcon, PlayIcon, RotateCcwIcon, RotateCwIcon } from "lucide-react";
import { memo } from "react";

import { SKIP_MS } from "@/features/meetings/hooks/use-player-keys";
import { speakerName, type Speaker, type TranscriptBlock } from "@/features/meetings/lib/speakers";
import { formatTimestamp } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";

import type { Player } from "@/features/meetings/hooks/use-player";

/** The recording's controls at the bottom of the page. The track shows who spoke when. */
export function PlayerDock({
  player,
  durationMs,
  transcript,
  speakers,
}: {
  player: Player;
  durationMs: number;
  transcript: readonly TranscriptBlock[];
  speakers: ReadonlyMap<string, Speaker>;
}) {
  const { currentMs, isPlaying, rate } = player;
  const progress = `${Math.min(100, (currentMs / durationMs) * 100)}%`;
  return (
    <section
      aria-label="Přehrávač"
      data-theme="dark"
      className="sticky bottom-0 z-10 bg-ink text-foreground lg:bottom-4 lg:mx-auto lg:mb-4 lg:w-[calc(100%-5rem)] lg:max-w-4xl lg:rounded-xl lg:shadow-lg"
    >
      <div className="flex items-center gap-2 px-4 py-3 sm:gap-3 sm:px-6">
        <Button
          size="icon"
          className="rounded-full"
          aria-label={isPlaying ? "Pozastavit" : "Přehrát"}
          onClick={player.toggle}
        >
          {isPlaying ? (
            <PauseIcon className="fill-current" />
          ) : (
            <PlayIcon className="fill-current" />
          )}
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          className="max-sm:hidden"
          aria-label="O 10 sekund zpět"
          onClick={() => player.seek(currentMs - SKIP_MS)}
        >
          <RotateCcwIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          className="max-sm:hidden"
          aria-label="O 10 sekund vpřed"
          onClick={() => player.seek(currentMs + SKIP_MS)}
        >
          <RotateCwIcon />
        </Button>
        <span className="min-w-10 text-right text-sm tabular-nums">
          {formatTimestamp(currentMs)}
        </span>
        <div className="group/track relative h-9 min-w-0 flex-1">
          <SpeakerTrack durationMs={durationMs} transcript={transcript} speakers={speakers} />
          {/* What has been played stands out from what has not. */}
          <div
            className="pointer-events-none absolute inset-y-0 right-0 bg-ink/60"
            style={{ left: progress }}
          />
          <div
            className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 rounded-full bg-foreground"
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
            className="absolute inset-0 size-full cursor-pointer rounded-md opacity-0"
          />
          <div className="pointer-events-none absolute -inset-1 rounded-lg ring-ring/50 group-has-focus-visible/track:ring-3" />
        </div>
        <span className="min-w-10 text-sm text-muted-foreground tabular-nums max-sm:hidden">
          {formatTimestamp(durationMs)}
        </span>
        <Button
          variant="ghost"
          size="sm"
          className="w-14 tabular-nums"
          aria-label={`Rychlost ${rate.toLocaleString("cs")}×`}
          onClick={player.nextRate}
        >
          {rate.toLocaleString("cs")}×
        </Button>
      </div>
    </section>
  );
}

/** Memoized: it can hold a thousand pieces, and the playhead moves several times a second. */
const SpeakerTrack = memo(function SpeakerTrack({
  durationMs,
  transcript,
  speakers,
}: {
  durationMs: number;
  transcript: readonly TranscriptBlock[];
  speakers: ReadonlyMap<string, Speaker>;
}) {
  const lanes = [...speakers.keys()];
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${durationMs} ${lanes.length || 1}`}
      preserveAspectRatio="none"
      className="absolute inset-0 size-full overflow-hidden rounded-md bg-foreground/6"
    >
      {transcript.map(({ speaker, startMs, endMs }) => {
        const name = speakerName(speaker);
        return (
          <rect
            key={`${startMs}-${name}`}
            x={startMs}
            width={endMs - startMs}
            y={lanes.indexOf(name) + 0.1}
            height={0.8}
            style={{ fill: speakers.get(name)?.color }}
          />
        );
      })}
    </svg>
  );
});
