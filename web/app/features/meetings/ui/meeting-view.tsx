import { cn } from "cn";
import { useMemo, useState, type ReactNode } from "react";

import { usePlayer } from "@/features/meetings/hooks/use-player";
import { usePlayerKeys } from "@/features/meetings/hooks/use-player-keys";
import { findCurrentBlock } from "@/features/meetings/lib/current-block";
import { meetingName } from "@/features/meetings/lib/meeting-name";
import { listSpeakers, type Speaker } from "@/features/meetings/lib/speakers";
import { summaryToMarkdown, transcriptToText } from "@/features/meetings/lib/summary-text";
import { formatShare } from "@/shared/lib/format";
import { Card, CardContent } from "@/shared/ui/card";
import { Page } from "@/shared/ui/page";
import { SegmentedControl } from "@/shared/ui/segmented-control";

import { CalendarLeaf, MeetingTimes } from "./meeting-date";
import { PanelHeader } from "./panel-header";
import { PlayerDock } from "./player-dock";
import { ProcessingNotice } from "./processing-notice";
import { Summary } from "./summary";
import { Transcript } from "./transcript";

import type { components } from "@generated/api/schema";

type Meeting = components["schemas"]["MeetingContent"];

type PhoneView = "notes" | "transcript";

const PHONE_VIEWS = [
  { value: "notes", label: "Zápis" },
  { value: "transcript", label: "Přepis" },
] as const;

/** A meeting as its owner and visitors of its link both see it. */
export function MeetingView({
  meeting,
  audioUrl,
  openAtMs = null,
  breadcrumbs,
  title,
  actions,
  reprocess,
  onToggleActionItem = null,
  onConnectAi,
}: {
  meeting: Meeting;
  audioUrl: string;
  /** The moment to show first. */
  openAtMs?: number | null;
  /** The way back, for those who came from somewhere in the app. */
  breadcrumbs?: ReactNode;
  title: ReactNode;
  actions?: ReactNode;
  /** Buttons that make the parts of the meeting again, for its owner. */
  reprocess?: { summary: ReactNode; transcript: ReactNode; retry: ReactNode };
  onToggleActionItem?: Parameters<typeof Summary>[0]["onToggle"];
  /** Only for people who can sign in: a visitor of a link has nothing to connect. */
  onConnectAi?: () => void;
}) {
  const { status, summary, transcript, startedAt, durationMs, hasAudio, audioPending } = meeting;
  // Audio that arrives late is mixed into a new recording.
  const isRecordingFinal = status !== "recording" && !audioPending;
  const player = usePlayer(openAtMs ?? 0, isRecordingFinal ? durationMs : null);
  usePlayerKeys(player, hasAudio);
  const speakers = useMemo(() => listSpeakers(transcript), [transcript]);
  const onPlay = hasAudio ? player.playFrom : null;
  // Next to each other on a wide screen, one at a time on a phone.
  const [phoneView, setPhoneView] = useState<PhoneView>(openAtMs == null ? "notes" : "transcript");
  const hasTranscript = transcript.length > 0;
  const name = meetingName(meeting.title);

  return (
    <>
      <Page size={hasTranscript ? "wide" : "default"} className="flex-1">
        <header>
          {breadcrumbs}
          <div className="flex flex-col justify-between gap-x-6 gap-y-5 md:flex-row md:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-4 sm:gap-5">
              <CalendarLeaf instant={startedAt} />
              <div className="min-w-0 flex-1">
                {title}
                <MeetingTimes meeting={meeting} />
              </div>
            </div>
            {actions}
          </div>
          <SpeakerShares speakers={[...speakers.values()]} />
        </header>
        {hasTranscript && (
          <SegmentedControl
            label="Co zobrazit"
            className="w-full *:flex-1 lg:hidden"
            options={PHONE_VIEWS}
            value={phoneView}
            onValueChange={setPhoneView}
          />
        )}
        <div
          className={cn(
            "grid items-start gap-6",
            hasTranscript && "lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]",
          )}
        >
          <article
            className={cn(
              "flex min-w-0 flex-col gap-6",
              hasTranscript && phoneView !== "notes" && "max-lg:hidden",
            )}
          >
            {(status !== "ready" || summary == null) && (
              <ProcessingNotice meeting={meeting} retry={reprocess?.retry} />
            )}
            {/* After a failure, the previous notes are better than none. */}
            {summary != null && (status === "ready" || status === "failed") && (
              <Card className="gap-0 pt-0 text-base lg:[--card-spacing:--spacing(8)]">
                <PanelHeader
                  title="Zápis"
                  fileName={`${name}.md`}
                  toText={() => summaryToMarkdown(name, summary)}
                  action={reprocess?.summary}
                  onConnectAi={onConnectAi}
                />
                <CardContent className="pt-(--card-spacing)">
                  <Summary summary={summary} onPlay={onPlay} onToggle={onToggleActionItem} />
                </CardContent>
              </Card>
            )}
          </article>
          {hasTranscript && (
            <section
              aria-labelledby="transcript-heading"
              className={cn(
                "min-w-0 lg:sticky lg:top-6",
                phoneView !== "transcript" && "max-lg:hidden",
              )}
            >
              <Card className="gap-0 py-0 text-base sm:[--card-spacing:--spacing(5)] lg:h-[calc(100dvh-8.5rem)]">
                <PanelHeader
                  id="transcript-heading"
                  title="Přepis"
                  fileName={`${name}.txt`}
                  toText={() => transcriptToText(name, transcript)}
                  action={reprocess?.transcript}
                  onConnectAi={onConnectAi}
                />
                <Transcript
                  blocks={transcript}
                  speakers={speakers}
                  currentIndex={
                    hasAudio || openAtMs != null
                      ? findCurrentBlock(transcript, player.currentMs)
                      : -1
                  }
                  isOpenedAtCurrent={openAtMs != null}
                  isPlaying={player.isPlaying}
                  onPlay={onPlay}
                />
              </Card>
            </section>
          )}
        </div>
      </Page>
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
    <div className="mt-5 flex flex-col gap-2.5">
      {speakers.length > 1 && (
        <div aria-hidden className="flex h-2 gap-0.5 overflow-hidden rounded-full">
          {speakers.map(({ name, color, share }) => (
            <span key={name} style={{ backgroundColor: color, flexGrow: share }} />
          ))}
        </div>
      )}
      <ul aria-label="Kdo mluvil" className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
        {speakers.map(({ name, color, share }) => (
          <li key={name} className="flex items-center gap-2">
            <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: color }} />
            {name}
            {speakers.length > 1 && (
              <span className="text-muted-foreground tabular-nums">{formatShare(share)}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
