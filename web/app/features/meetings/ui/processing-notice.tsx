import type { components } from "@generated/api/schema";

type Meeting = components["schemas"]["MeetingContent"];

const FAILED_STEP = {
  transcript: "Přepis se nepodařilo dokončit.",
  summary: "Přepis je hotový, ale zápis se nepodařilo vytvořit.",
};

/** What stands in for the summary until there is one. */
export function ProcessingNotice({ meeting }: { meeting: Meeting }) {
  const { status, durationMs, transcribedMs, transcript } = meeting;
  switch (status) {
    case "recording":
      return (
        <Notice title="Hovor se právě nahrává">
          Zápis se začne připravovat hned po jeho konci. Přepis přibývá už teď.
        </Notice>
      );
    case "transcribing":
      return (
        <Notice title="Přepisuji nahrávku">
          <progress
            aria-label="Průběh přepisu"
            className="mt-3 h-1.5 w-full overflow-hidden rounded-full [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary [&::-webkit-progress-value]:transition-all"
            max={durationMs}
            value={transcribedMs}
          />
        </Notice>
      );
    case "summarizing":
      return <Notice title="Píšu zápis">Obvykle to trvá do minuty.</Notice>;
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

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div role="status" className="max-w-prose rounded-xl border border-dashed p-6">
      <h2 className="font-semibold">{title}</h2>
      <div className="mt-1 text-muted-foreground">{children}</div>
    </div>
  );
}
