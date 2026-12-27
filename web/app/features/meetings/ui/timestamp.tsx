import { timestampVariants } from "@/features/meetings/lib/timestamp-variants";
import { formatTimestamp } from "@/shared/lib/format";

import type { VariantProps } from "class-variance-authority";

/** A moment in the recording. Plays from it, while there is a recording. */
export function Timestamp({
  ms,
  onPlay,
  variant,
}: { ms: number; onPlay: ((ms: number) => void) | null } & VariantProps<typeof timestampVariants>) {
  const time = formatTimestamp(ms);
  if (onPlay == null)
    return <span className="text-sm text-muted-foreground tabular-nums">{time}</span>;
  return (
    <button
      type="button"
      aria-label={`Přehrát od ${time}`}
      onClick={() => onPlay(ms)}
      className={timestampVariants({ variant })}
    >
      {time}
    </button>
  );
}
