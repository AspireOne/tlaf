import { formatTimestamp } from "@/shared/lib/format";

/** A moment in the recording. Plays from it, while there is a recording. */
export function Timestamp({ ms, onPlay }: { ms: number; onPlay: ((ms: number) => void) | null }) {
  const time = formatTimestamp(ms);
  if (onPlay == null)
    return <span className="text-sm text-muted-foreground tabular-nums">{time}</span>;
  return (
    <button
      type="button"
      aria-label={`Přehrát od ${time}`}
      onClick={() => onPlay(ms)}
      className="rounded-sm text-sm font-medium text-link tabular-nums outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {time}
    </button>
  );
}
