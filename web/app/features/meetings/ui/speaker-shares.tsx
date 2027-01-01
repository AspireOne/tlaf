import { formatShare } from "@/shared/lib/format";

import type { Speaker } from "@/features/meetings/lib/speakers";

/** How much each person spoke. Says nothing about a single speaker. */
export function SpeakerShares({ speakers }: { speakers: readonly Speaker[] }) {
  if (speakers.length < 2) return null;
  return (
    <div className="flex flex-col gap-2.5 p-2">
      <div aria-hidden className="flex h-2 gap-0.5 overflow-hidden rounded-full">
        {speakers.map(({ name, color, share }) => (
          <span key={name} style={{ backgroundColor: color, flexGrow: share }} />
        ))}
      </div>
      <ul aria-label="Kdo mluvil" className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
        {speakers.map(({ name, color, share }) => (
          <li key={name} className="flex items-center gap-2">
            <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: color }} />
            {name}
            <span className="text-muted-foreground tabular-nums">{formatShare(share)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
