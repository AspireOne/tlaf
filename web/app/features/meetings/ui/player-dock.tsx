import { PauseIcon, PlayIcon, RotateCcwIcon, RotateCwIcon, type LucideIcon } from "lucide-react";

import { SKIP_MS } from "@/features/meetings/hooks/use-player-keys";
import { formatTimestamp } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";

import { PlayerTrack } from "./player-track";

import type { ComponentProps } from "react";

/**
 * The recording's track, with the controls below. They are a bar at the bottom of the page; in a
 * workspace they lie on the foot of the transcript's card, in the same columns as the page, and
 * `MeetingView` keeps their height free there.
 */
export function PlayerDock({
  player,
  durationMs,
  transcript,
  speakers,
  summary,
}: ComponentProps<typeof PlayerTrack>) {
  const { currentMs, isPlaying, rate } = player;
  return (
    <section
      aria-label="Přehrávač"
      className="sticky bottom-0 z-10 border-t bg-card text-card-foreground workspace:pointer-events-none workspace:absolute workspace:inset-x-0 workspace:bottom-4 workspace:border-0 workspace:bg-transparent"
    >
      <div className="mx-auto max-w-page-wide px-4 sm:px-6 lg:px-10 workspace:grid workspace:grid-cols-2 workspace:gap-4">
        <div className="flex h-20 flex-col justify-center workspace:pointer-events-auto workspace:col-start-2 workspace:border-t workspace:px-5">
          <PlayerTrack
            player={player}
            durationMs={durationMs}
            transcript={transcript}
            speakers={speakers}
            summary={summary}
          />
          <div className="flex items-center gap-3">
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
            <span className="text-sm text-muted-foreground tabular-nums">
              <span className="font-medium text-foreground">{formatTimestamp(currentMs)}</span>
              {" / "}
              {formatTimestamp(durationMs)}
            </span>
            <Button
              variant="secondary"
              size="sm"
              className="ml-auto w-14 rounded-full tabular-nums"
              aria-label={`Rychlost ${rate.toLocaleString("cs")}×`}
              onClick={player.nextRate}
            >
              {rate.toLocaleString("cs")}×
            </Button>
          </div>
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
