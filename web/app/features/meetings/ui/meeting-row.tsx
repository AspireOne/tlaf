import { meetingName } from "@/features/meetings/lib/meeting-name";
import { formatTime } from "@/shared/lib/format";
import { Card } from "@/shared/ui/card";

import { MeetingFacts } from "./meeting-facts";
import { MeetingLink } from "./meeting-link";
import { ShareStatus } from "./share-status";
import { StatusBadge } from "./status-badge";
import { TopicTags } from "./topic-tags";

import type { components } from "@generated/api/schema";

/** One meeting in a list: when, what about, with whom. */
export function MeetingRow({ meeting }: { meeting: components["schemas"]["MeetingListItem"] }) {
  const { id, title, startedAt, status, overview } = meeting;
  return (
    <li>
      <Card interactive className="flex-row gap-4 px-4 py-4 sm:gap-6 sm:px-6 sm:py-5">
        <span className="w-10 shrink-0 pt-0.5 text-sm text-muted-foreground tabular-nums">
          {formatTime(startedAt)}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-2.5">
          <span className="flex items-start justify-between gap-3">
            <span className="line-clamp-2 text-base font-semibold">
              <MeetingLink meetingId={id}>{meetingName(title)}</MeetingLink>
            </span>
            <span className="flex shrink-0 items-center gap-3">
              <StatusBadge status={status} />
              <ShareStatus meeting={meeting} />
            </span>
          </span>
          {overview != null && (
            <span className="-mt-1 line-clamp-2 max-w-prose text-sm text-pretty text-muted-foreground">
              {overview}
            </span>
          )}
          <TopicTags topics={meeting.topics} />
          <MeetingFacts meeting={meeting} />
        </span>
      </Card>
    </li>
  );
}
