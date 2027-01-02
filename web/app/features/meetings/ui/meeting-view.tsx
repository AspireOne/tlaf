import { cn } from "cn";
import { useMemo, useState, type ReactNode } from "react";

import { usePlayer } from "@/features/meetings/hooks/use-player";
import { usePlayerKeys } from "@/features/meetings/hooks/use-player-keys";
import { findCurrentBlock } from "@/features/meetings/lib/current-block";
import { meetingName } from "@/features/meetings/lib/meeting-name";
import { listSpeakers } from "@/features/meetings/lib/speakers";
import { summaryToMarkdown, transcriptToText } from "@/features/meetings/lib/summary-text";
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
  // After a failure, the previous notes are better than none.
  const shownSummary = status === "ready" || status === "failed" ? summary : null;
  const hasTranscript = transcript.length > 0;
  const name = meetingName(meeting.title);

  return (
    <div
      data-workspace={hasTranscript || undefined}
      // Without a height of its own, it gets exactly what the window has left, if that is usable.
      className="flex flex-1 flex-col workspace:relative workspace:min-h-96 workspace:basis-0"
    >
      <Page
        size={hasTranscript ? "wide" : "default"}
        className="flex-1 workspace:min-h-0 workspace:gap-4 workspace:py-4"
      >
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
            "grid items-start gap-6 workspace:min-h-0 workspace:flex-1 workspace:grid-rows-[minmax(0,1fr)] workspace:items-stretch workspace:gap-4",
            hasTranscript && "lg:grid-cols-2",
          )}
        >
          <article
            className={cn(
              "flex min-w-0 flex-col gap-6 workspace:min-h-0 workspace:gap-4",
              hasTranscript && phoneView !== "notes" && "max-lg:hidden",
            )}
          >
            {(status !== "ready" || summary == null) && (
              <ProcessingNotice meeting={meeting} retry={reprocess?.retry} />
            )}
            {shownSummary != null && (
              <Card className="gap-0 py-0 text-base sm:[--card-spacing:--spacing(5)] workspace:min-h-0 workspace:flex-1">
                <PanelHeader
                  title="Zápis"
                  fileName={`${name}.md`}
                  toText={() => summaryToMarkdown(name, shownSummary)}
                  action={reprocess?.summary}
                  onConnectAi={onConnectAi}
                />
                <CardContent className="relative py-(--card-spacing) workspace:min-h-0 workspace:flex-1 workspace:overflow-y-auto">
                  <Summary
                    summary={shownSummary}
                    speakers={speakers}
                    onPlay={onPlay}
                    onToggle={onToggleActionItem}
                  />
                </CardContent>
              </Card>
            )}
          </article>
          {hasTranscript && (
            <section
              aria-labelledby="transcript-heading"
              className={cn(
                "min-w-0 workspace:min-h-0",
                phoneView !== "transcript" && "max-lg:hidden",
              )}
            >
              <Card
                className={cn(
                  "gap-0 py-0 text-base sm:[--card-spacing:--spacing(5)] workspace:h-full",
                  // The player lies here.
                  hasAudio && "workspace:pb-20",
                )}
              >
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
                  people={meeting.people}
                  currentIndex={
                    hasAudio || openAtMs != null
                      ? findCurrentBlock(transcript, player.currentMs)
                      : -1
                  }
                  isOpenedAtCurrent={openAtMs != null}
                  playhead={hasAudio ? player : null}
                  isPlaying={player.isPlaying}
                  jumpCount={player.jumpCount}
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
            summary={shownSummary}
          />
        </>
      )}
    </div>
  );
}
