import { ProcessingSteps } from "./processing-steps";

import type { components } from "@generated/api/schema";

type Meeting = components["schemas"]["MeetingContent"];

const FAILED_STEP = {
  transcript: "Přepis se nepodařilo dokončit.",
  summary: "Přepis je hotový, ale zápis se nepodařilo vytvořit.",
};

/** What stands in for the summary until there is one. */
export function ProcessingNotice({ meeting }: { meeting: Meeting }) {
  const { status, durationMs, transcribedMs, transcript, waitsForService } = meeting;
  if (waitsForService && status !== "recording") {
    return (
      <Notice title="Zpracování na chvíli stojí" status={status}>
        Služba, která ho dělá, teď neodpovídá. Nic se neztratilo a pokračovat se bude samo.
      </Notice>
    );
  }
  switch (status) {
    case "recording":
      return (
        <Notice title="Hovor se právě nahrává" status={status}>
          Přepis i zápis se tu objeví chvíli po jeho konci.
        </Notice>
      );
    case "transcribing":
      return (
        <Notice title="Přepisuji nahrávku" status={status}>
          <progress
            aria-label="Průběh přepisu"
            className="mt-3 h-1.5 w-full overflow-hidden rounded-full [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary [&::-webkit-progress-value]:transition-all"
            max={durationMs}
            value={transcribedMs}
          />
        </Notice>
      );
    case "summarizing":
      return (
        <Notice title="Píšu zápis" status={status}>
          Obvykle to trvá do tří minut.
        </Notice>
      );
    case "failed":
      return (
        <Notice title={transcript.length > 0 ? FAILED_STEP.summary : FAILED_STEP.transcript}>
          V nabídce schůzky můžete zpracování spustit znovu.
        </Notice>
      );
    case "ready":
      return (
        <Notice title="V nahrávce nikdo nemluví">Není z čeho připravit přepis ani zápis.</Notice>
      );
  }
}

function Notice({
  title,
  status,
  children,
}: {
  title: string;
  /** Given while the meeting is on its way, to show how far it is. */
  status?: Meeting["status"];
  children: React.ReactNode;
}) {
  return (
    <div
      role="status"
      className="mb-8 max-w-prose animate-in rounded-xl border border-dashed p-6 fade-in"
    >
      {status != null && (
        <div className="mb-5">
          <ProcessingSteps status={status} />
        </div>
      )}
      <h2 className="font-semibold">{title}</h2>
      <div className="mt-1 text-muted-foreground">{children}</div>
    </div>
  );
}
