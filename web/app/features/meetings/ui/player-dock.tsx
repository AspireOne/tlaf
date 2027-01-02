import { PauseIcon, PlayIcon, RotateCcwIcon, RotateCwIcon, type LucideIcon } from "lucide-react";
import { memo } from "react";

import { SKIP_MS } from "@/features/meetings/hooks/use-player-keys";
import { speakerName, type Speaker, type TranscriptBlock } from "@/features/meetings/lib/speakers";
import { formatTimestamp } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";

import type { Player } from "@/features/meetings/hooks/use-player";

/**
 * The recording's controls. The track shows who spoke when. They are a bar at the bottom of the
 * page; in a workspace they lie on the foot of the transcript's card, in the same columns as the
 * page, and `MeetingView` keeps their height free there.
 */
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
      className="sticky bottom-0 z-10 border-t bg-card text-card-foreground workspace:pointer-events-none workspace:absolute workspace:inset-x-0 workspace:bottom-4 workspace:border-0 workspace:bg-transparent"
    >
      <div className="mx-auto max-w-page-wide px-4 sm:px-6 lg:px-10 workspace:grid workspace:grid-cols-2 workspace:gap-4">
        <div className="flex h-15 items-center gap-3 workspace:pointer-events-auto workspace:col-start-2 workspace:border-t workspace:px-4">
          <div className="flex items-center gap-1">
            <Button
              size="icon"
              className="rounded-full"
              aria-label={isPlaying ? "Pozastavit" : "Přehrát"}
              onClick={player.toggle}
            >
              {isPlaying ? (
                <PauseIcon className="fill-current" />
              ) : (
                <PlayIcon className="translate-x-px fill-current" />
              )}
            </Button>
            <div className="flex">
              <SkipButton
                label="O 10 sekund zpět"
                Icon={RotateCcwIcon}
                onClick={() => player.seek(currentMs - SKIP_MS)}
              />
              <SkipButton
                label="O 10 sekund vpřed"
                Icon={RotateCwIcon}
                onClick={() => player.seek(currentMs + SKIP_MS)}
              />
            </div>
          </div>
          <span className="min-w-10 text-right text-sm font-medium tabular-nums sm:-ml-1.5">
            {formatTimestamp(currentMs)}
          </span>
          <div className="group/track relative h-9 min-w-0 flex-1">
            <SpeakerTrack durationMs={durationMs} transcript={transcript} speakers={speakers} />
            {/* What has been played stands out from what has not. */}
            <div
              className="pointer-events-none absolute inset-y-0 right-0 bg-card/60"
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
              // A press on the thumb does not move it, so a wide one would swallow small jumps.
              className="absolute inset-0 size-full cursor-pointer appearance-none rounded-md opacity-0 [&::-moz-range-thumb]:w-px [&::-moz-range-thumb]:border-0 [&::-webkit-slider-thumb]:h-full [&::-webkit-slider-thumb]:w-px [&::-webkit-slider-thumb]:appearance-none"
            />
            <div className="pointer-events-none absolute -inset-1 rounded-lg ring-ring/50 group-has-focus-visible/track:ring-3" />
          </div>
          <span className="min-w-10 text-sm text-muted-foreground tabular-nums max-sm:hidden workspace:max-xl:hidden">
            {formatTimestamp(durationMs)}
          </span>
          <Button
            variant="secondary"
            size="sm"
            className="w-14 rounded-full tabular-nums"
            aria-label={`Rychlost ${rate.toLocaleString("cs")}×`}
            onClick={player.nextRate}
          >
            {rate.toLocaleString("cs")}×
          </Button>
        </div>
      </div>
    </section>
  );
}

function SkipButton({
  label,
  Icon,
  onClick,
}: {
  label: string;
  Icon: LucideIcon;
  onClick: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className="relative text-muted-foreground max-sm:hidden"
      aria-label={label}
      onClick={onClick}
    >
      <Icon className="size-6" strokeWidth={1.5} />
      <span
        aria-hidden
        className="absolute inset-0 grid place-items-center text-[0.5rem] font-bold"
      >
        {SKIP_MS / 1000}
      </span>
    </Button>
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
