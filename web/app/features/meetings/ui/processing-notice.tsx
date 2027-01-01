import { MicOffIcon, TriangleAlertIcon } from "lucide-react";

import { formatShare } from "@/shared/lib/format";
import { Card, CardContent, CardHeader } from "@/shared/ui/card";
import { Notice } from "@/shared/ui/notice";
import { Semicolon } from "@/shared/ui/semicolon";
import { Skeleton } from "@/shared/ui/skeleton";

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
        <OnTheWay title="Přepisuji nahrávku" status={status}>
          <span className="flex items-center gap-3">
            <progress
              aria-label="Průběh přepisu"
              className="h-2 w-full max-w-md overflow-hidden rounded-full [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-primary [&::-webkit-progress-value]:transition-all"
              max={durationMs}
              value={transcribedMs}
            />
            <span className="tabular-nums">
              {formatShare(durationMs === 0 ? 0 : transcribedMs / durationMs)}
            </span>
          </span>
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
  children,
}: {
  title: string;
  status: Meeting["status"];
  isPaused?: boolean;
  children: ReactNode;
}) {
  const isRecording = status === "recording";
  return (
    <Card className="animate-in text-base fade-in">
      <CardHeader className="flex flex-wrap items-center justify-between gap-4 border-b">
        <ProcessingSteps status={status} />
      </CardHeader>
      <CardContent className="flex items-center gap-4" role="status">
        {isRecording && <Waveform isRecording />}
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold">{title}</h2>
          <div className="mt-0.5 text-sm text-muted-foreground">{children}</div>
        </div>
      </CardContent>
      {isRecording ? (
        <CardContent aria-hidden className="flex max-w-3xl flex-col gap-3 pt-2 opacity-70">
          {["w-11/12", "w-full", "w-3/5", "mt-5 w-1/4", "w-4/5", "w-2/3"].map((width) => (
            <Skeleton key={width} className={`h-3.5 animate-none ${width}`} />
          ))}
        </CardContent>
      ) : (
        <CardContent className="flex justify-center py-10">
          <Semicolon isMoving={!isPaused} className="h-28" />
        </CardContent>
      )}
    </Card>
  );
}
