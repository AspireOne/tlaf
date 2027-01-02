import { useEffect, useRef, useState } from "react";

import { $api } from "@/shared/api/client";
import { LoadError } from "@/shared/ui/load-error";
import { Skeleton } from "@/shared/ui/skeleton";

import type { components } from "@generated/api/schema";
import type { ReactNode } from "react";

type Meeting = components["schemas"]["MeetingListItem"];

const SKELETONS = 4;

/** Only to read: tasks are checked off in the notes, which the card around this opens. */
export function Highlights({ meeting, kind }: { meeting: Meeting; kind: "tasks" | "topics" }) {
  return (
    <section className="flex flex-col rounded-lg bg-link-faint p-4 sm:p-5 lg:min-h-60">
      <div className="mb-3 flex items-baseline gap-2">
        <h3 className="font-heading text-lg font-semibold">
          {kind === "tasks" ? "Akční body" : "Témata"}
        </h3>
        <span className="font-medium text-muted-foreground tabular-nums">
          {kind === "tasks" ? meeting.openActionItems : meeting.topics.length}
        </span>
      </div>
      {kind === "tasks" ? (
        <OpenTasks meetingId={meeting.id} count={meeting.openActionItems} />
      ) : (
        <Points points={meeting.topics.map((topic) => ({ key: topic, content: topic }))} />
      )}
    </section>
  );
}

function OpenTasks({ meetingId, count }: { meetingId: string; count: number }) {
  const { data: meeting, error } = $api.useQuery("get", "/api/meetings/{meetingId}", {
    params: { path: { meetingId } },
  });
  if (meeting == null) {
    if (error != null) return <LoadError error={error} />;
    return (
      <div aria-hidden className="flex flex-col gap-3">
        {Array.from({ length: Math.min(count, SKELETONS) }, (_, index) => (
          <Skeleton key={index} className="h-10" />
        ))}
      </div>
    );
  }
  const open = meeting.summary?.actionItems.filter(({ done }) => !done) ?? [];
  return (
    <Points
      points={open.map(({ id, text, assignee }) => ({
        key: id,
        content: (
          <>
            {text}
            {assignee != null && <span className="text-muted-foreground"> ({assignee})</span>}
          </>
        ),
      }))}
    />
  );
}

/**
 * As many points as fit beside the notes, which alone decide how tall the card is, and how many more
 * there are. A point that does not fit whole wraps into a second column, out of sight. On a narrow
 * screen, the first five.
 */
function Points({ points }: { points: readonly { key: string | number; content: ReactNode }[] }) {
  const listRef = useRef<HTMLUListElement>(null);
  const [hiddenCount, setHiddenCount] = useState(0);
  useEffect(() => {
    const list = listRef.current;
    if (list == null) return undefined;
    const items = [...list.querySelectorAll("li")];
    // Only the first column shows. What is not displayed at all has no offset.
    const observer = new ResizeObserver(() =>
      setHiddenCount(items.filter((item) => item.offsetLeft !== items[0]?.offsetLeft).length),
    );
    for (const element of [list, ...items]) observer.observe(element);
    return () => observer.disconnect();
  }, [points]);
  return (
    <>
      <ul
        ref={listRef}
        className="flex flex-col gap-x-5 gap-y-2.5 overflow-hidden lg:h-0 lg:grow lg:flex-wrap"
      >
        {points.map(({ key, content }) => (
          <li key={key} className="flex w-full gap-3 leading-snug max-lg:nth-[n+6]:hidden">
            <span
              aria-hidden
              className="mt-[0.45em] size-1.5 shrink-0 rounded-full bg-primary/50"
            />
            <span className="line-clamp-2">{content}</span>
          </li>
        ))}
      </ul>
      {/* Keeps its place when empty: coming and going, it would change how many points fit. */}
      <p className="mt-1 min-h-5 pl-4.5 text-muted-foreground max-lg:empty:hidden">
        {hiddenCount > 0 && formatOthers(hiddenCount)}
      </p>
    </>
  );
}

const PLURAL = new Intl.PluralRules("cs");

/** "a další 3", "a dalších 8" */
const formatOthers = (count: number) =>
  `${PLURAL.select(count) === "other" ? "a dalších" : "a další"} ${count}`;
