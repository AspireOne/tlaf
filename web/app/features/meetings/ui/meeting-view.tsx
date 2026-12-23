import { cn } from "cn";
import { useMemo, useState, type ReactNode } from "react";

import { usePlayer } from "@/features/meetings/hooks/use-player";
import { usePlayerKeys } from "@/features/meetings/hooks/use-player-keys";
import { findCurrentBlock } from "@/features/meetings/lib/current-block";
import { listSpeakers, type Speaker } from "@/features/meetings/lib/speakers";
import { formatDay, formatDuration, formatShare, formatTime } from "@/shared/lib/format";
import { ToggleGroup, ToggleGroupItem } from "@/shared/ui/toggle-group";

import { PlayerDock } from "./player-dock";
import { ProcessingNotice } from "./processing-notice";
import { Summary } from "./summary";
import { Transcript } from "./transcript";

import type { components } from "@generated/api/schema";

type Meeting = components["schemas"]["MeetingContent"];

type PhoneView = "notes" | "transcript";

/** A meeting as its owner and visitors of its link both see it. */
export function MeetingView({
  meeting,
  audioUrl,
  openAtMs = null,
  title,
  actions,
  onToggleActionItem = null,
}: {
  meeting: Meeting;
  audioUrl: string;
  /** The moment to show first. */
  openAtMs?: number | null;
  title: ReactNode;
  actions?: ReactNode;
  onToggleActionItem?: Parameters<typeof Summary>[0]["onToggle"];
}) {
  const { status, summary, transcript, startedAt, durationMs, hasAudio } = meeting;
  const player = usePlayer(openAtMs ?? 0);
  usePlayerKeys(player, hasAudio);
  const speakers = useMemo(() => listSpeakers(transcript), [transcript]);
  const onPlay = hasAudio ? player.playFrom : null;
  // Next to each other on a wide screen, one at a time on a phone.
  const [phoneView, setPhoneView] = useState<PhoneView>(openAtMs == null ? "notes" : "transcript");
  const hasTranscript = transcript.length > 0;

  return (
    <>
      <div className="mx-auto grid w-full max-w-7xl flex-1 content-start gap-6 px-4 pt-6 pb-8 sm:px-6 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-10">
        <article className="min-w-0">
          <header className="lg:mb-8">
            <div className="flex items-start justify-between gap-4">
              {title}
              {actions}
            </div>
            <p className="mt-1.5 text-muted-foreground first-letter:uppercase">
              {formatDay(startedAt)} v {formatTime(startedAt)}, {formatDuration(durationMs)}
            </p>
            <SpeakerShares speakers={[...speakers.values()]} />
          </header>
          {hasTranscript && (
            <ToggleGroup
              aria-label="Co zobrazit"
              variant="outline"
              spacing={0}
              className="mt-6 w-full lg:hidden"
              value={[phoneView]}
              onValueChange={([pressed]) => {
                if (pressed === "notes" || pressed === "transcript") setPhoneView(pressed);
              }}
            >
              <ToggleGroupItem value="notes" className="flex-1">
                Zápis
              </ToggleGroupItem>
              <ToggleGroupItem value="transcript" className="flex-1">
                Přepis
              </ToggleGroupItem>
            </ToggleGroup>
          )}
          <div
            className={cn("max-lg:mt-6", hasTranscript && phoneView !== "notes" && "max-lg:hidden")}
          >
            {(status !== "ready" || summary == null) && <ProcessingNotice meeting={meeting} />}
            {/* After a failure, the previous notes are better than none. */}
            {summary != null && (status === "ready" || status === "failed") && (
              <Summary summary={summary} onPlay={onPlay} onToggle={onToggleActionItem} />
            )}
          </div>
        </article>
        {hasTranscript && (
          <section
            aria-labelledby="transcript-heading"
            className={cn(
              "flex min-w-0 flex-col rounded-xl border bg-card lg:sticky lg:top-6 lg:h-[calc(100dvh-10rem)]",
              phoneView !== "transcript" && "max-lg:hidden",
            )}
          >
            <h2 id="transcript-heading" className="border-b px-5 py-3 font-semibold">
              Přepis
            </h2>
            <Transcript
              blocks={transcript}
              speakers={speakers}
              currentIndex={
                hasAudio || openAtMs != null ? findCurrentBlock(transcript, player.currentMs) : -1
              }
              isOpenedAtCurrent={openAtMs != null}
              isPlaying={player.isPlaying}
              onPlay={onPlay}
            />
          </section>
        )}
      </div>
      {hasAudio && (
        <>
          {/* oxlint-disable-next-line jsx-a11y/media-has-caption -- The transcript is on the page. */}
          <audio {...player.audioProps} src={audioUrl} preload="metadata" />
          <PlayerDock
            player={player}
            durationMs={durationMs}
            transcript={transcript}
            speakers={speakers}
          />
        </>
      )}
    </>
  );
}

function SpeakerShares({ speakers }: { speakers: readonly Speaker[] }) {
  if (speakers.length === 0) return null;
  return (
    <ul aria-label="Kdo mluvil" className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
      {speakers.map(({ name, color, share }) => (
        <li key={name} className="flex items-center gap-2">
          <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: color }} />
          {name}
          <span className="text-muted-foreground tabular-nums">{formatShare(share)}</span>
        </li>
      ))}
    </ul>
  );
}
