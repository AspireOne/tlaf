import { Link } from "@tanstack/react-router";
import { ListTodoIcon } from "lucide-react";

import { formatDuration, formatTime } from "@/shared/lib/format";

import { SpeakerAvatars } from "./speaker-avatars";
import { StatusBadge } from "./status-badge";
import { UNTITLED } from "./title-field";

import type { components } from "@generated/api/schema";

/** One meeting in a list: when, what about, with whom. */
export function MeetingRow({ meeting }: { meeting: components["schemas"]["MeetingListItem"] }) {
  const { id, title, startedAt, durationMs, status, speakers, overview, openActionItems } = meeting;
  return (
    <li>
      <Link
        to="/meetings/$meetingId"
        params={{ meetingId: id }}
        className="group/row flex gap-4 px-4 py-4 transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted sm:px-5"
      >
        <span className="w-10 shrink-0 pt-0.5 text-sm text-muted-foreground tabular-nums">
          {formatTime(startedAt)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-3">
            <span className="line-clamp-2 font-medium">{title ?? UNTITLED}</span>
            <StatusBadge status={status} />
          </span>
          {overview != null && (
            <span className="mt-1 line-clamp-2 text-sm text-pretty text-muted-foreground">
              {overview}
            </span>
          )}
          <span className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground empty:hidden">
            <SpeakerAvatars speakers={speakers} />
            {status === "ready" && <span>{formatDuration(durationMs)}</span>}
            {openActionItems > 0 && (
              <span className="flex items-center gap-1.5">
                <ListTodoIcon aria-hidden className="size-4" />
                {formatTaskCount(openActionItems)}
              </span>
            )}
          </span>
        </span>
      </Link>
    </li>
  );
}

const PLURAL = new Intl.PluralRules("cs");
const TASKS: Partial<Record<Intl.LDMLPluralRule, string>> = { one: "úkol", few: "úkoly" };

const formatTaskCount = (count: number) => `${count} ${TASKS[PLURAL.select(count)] ?? "úkolů"}`;
