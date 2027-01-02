import { MicOffIcon, TriangleAlertIcon } from "lucide-react";

import { Card, CardContent, CardHeader } from "@/shared/ui/card";
import { Notice } from "@/shared/ui/notice";
import { Semicolon } from "@/shared/ui/semicolon";

import { ProcessingSteps } from "./processing-steps";
import { Waveform } from "./waveform";

import type { components } from "@generated/api/schema";
import type { ReactNode } from "react";

type Meeting = components["schemas"]["MeetingContent"];

const FAILED_STEP = {
  transcript: "Přepis se nepodařilo dokončit",
  summary: "Přepis je hotový, ale zápis se nepodařilo vytvořit",
};

/** What stands in for the summary until there is one. */
export function ProcessingNotice({ meeting, retry }: { meeting: Meeting; retry?: ReactNode }) {
  const { status, durationMs, transcribedMs, transcript, waitsForService } = meeting;
  if (waitsForService && status !== "recording") {
    return (
      <OnTheWay title="Zpracování na chvíli stojí" status={status} isPaused>
        Služba, která ho dělá, teď neodpovídá. Nic se neztratilo a pokračovat se bude samo.
      </OnTheWay>
    );
  }
  switch (status) {
    case "recording":
      return (
        <OnTheWay title="Hovor se právě nahrává" status={status}>
          Přepis i zápis se tu objeví chvíli po jeho konci.
        </OnTheWay>
      );
    case "transcribing":
      return (
        <OnTheWay
          title="Přepisuji nahrávku"
          status={status}
          progress={durationMs === 0 ? 0 : transcribedMs / durationMs}
        >
          Jakmile bude přepis hotový, začne se psát zápis.
        </OnTheWay>
      );
    case "summarizing":
      return (
        <OnTheWay title="Píšu zápis" status={status}>
          Obvykle to trvá do tří minut.
        </OnTheWay>
      );
    case "failed":
      return (
        <Notice
          role="status"
          variant="destructive"
          icon={<TriangleAlertIcon />}
          title={transcript.length > 0 ? FAILED_STEP.summary : FAILED_STEP.transcript}
          action={retry}
        >
          Během zpracování se něco pokazilo.
        </Notice>
      );
    case "ready":
      return (
        <Notice role="status" icon={<MicOffIcon />} title="V nahrávce nikdo nemluví" action={retry}>
          Není z čeho připravit přepis ani zápis.
        </Notice>
      );
  }
}

/** Shows how far the notes are, and where they are going to be. */
function OnTheWay({
  title,
  status,
  isPaused = false,
  progress,
  children,
}: {
  title: string;
  status: Meeting["status"];
  isPaused?: boolean;
  /** The share of the current step that is done, where it is known. */
  progress?: number;
  children: ReactNode;
}) {
  return (
    <Card className="animate-in text-base fade-in workspace:min-h-0 workspace:flex-1 workspace:pt-0">
      {/* Beside the transcript, as high as its `PanelHeader`, so that their lines meet. */}
      <CardHeader className="relative flex items-center justify-center border-b workspace:h-13.25 workspace:shrink-0 workspace:py-0!">
        <ProcessingSteps status={status} progress={progress} />
        {progress !== undefined && (
          // Fills the line under the steps.
          <progress
            aria-label="Průběh přepisu"
            className="absolute inset-x-0 -bottom-0.5 h-0.75 w-full appearance-none bg-border [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-border [&::-webkit-progress-value]:rounded-r-full [&::-webkit-progress-value]:bg-primary [&::-webkit-progress-value]:transition-all"
            value={progress}
          />
        )}
      </CardHeader>
      <CardContent className="flex flex-col items-center justify-center gap-8 py-10 text-center workspace:min-h-0 workspace:flex-1 workspace:py-0">
        {status === "recording" ? (
          <div className="grid h-28 place-items-center *:scale-200">
            <Waveform isRecording />
          </div>
        ) : (
          <Semicolon isMoving={!isPaused} className="h-28" />
        )}
        <div role="status">
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="mt-0.5 text-sm text-balance text-muted-foreground">{children}</p>
        </div>
      </CardContent>
    </Card>
  );
}
