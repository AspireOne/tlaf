import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowRightIcon } from "lucide-react";
import { useEffect, type ReactNode } from "react";

import { isProcessing, POLL_MS } from "@/features/meetings/lib/polling";
import { MeetingRow } from "@/features/meetings/ui/meeting-row";
import { MeetingsSkeleton } from "@/features/meetings/ui/meetings-skeleton";
import { TaskList } from "@/features/meetings/ui/task-list";
import { $api } from "@/shared/api/client";
import { formatDay, formatToday, greeting } from "@/shared/lib/format";
import { buttonVariants } from "@/shared/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/ui/card";
import { LoadError } from "@/shared/ui/load-error";

import { MeetingTime } from "./meeting-time";
import { OngoingMeetings } from "./ongoing-meetings";

import type { components } from "@generated/api/schema";

type Meeting = components["schemas"]["MeetingListItem"];

const MAX_MEETINGS = 6;
const MAX_TASKS = 6;

/**
 * The first page: what is going on, what the last meetings were about, and what came out of them.
 * `notice` stands above it, `firstSteps` replaces it before the first meeting.
 */
export function OverviewPage({
  userName,
  notice,
  firstSteps,
}: {
  userName: string;
  notice: ReactNode;
  firstSteps: ReactNode;
}) {
  const { data: meetings, error } = $api.useQuery("get", "/api/meetings", undefined, {
    refetchInterval: ({ state: { data } }) =>
      data?.some((meeting) => isProcessing(meeting)) === true && POLL_MS,
  });
  if (meetings == null) {
    return error == null ? <MeetingsSkeleton /> : <LoadError error={error} />;
  }
  if (meetings.length === 0) return firstSteps;
  const ongoing = meetings.filter((meeting) => isProcessing(meeting));
  const finished = meetings.filter((meeting) => !isProcessing(meeting));
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header>
        <h1 className="text-3xl font-semibold">{greeting(userName)}</h1>
        <p className="mt-1 text-muted-foreground">Je {formatToday()}.</p>
      </header>
      {notice}
      {ongoing.length > 0 && <OngoingMeetings meetings={ongoing} />}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <RecentMeetings meetings={finished} />
        <aside className="grid gap-6 sm:max-lg:grid-cols-2">
          <OpenTasks finishedMeetings={finished.length} />
          <MeetingTime meetings={meetings} />
        </aside>
      </div>
    </div>
  );
}

function RecentMeetings({ meetings }: { meetings: readonly Meeting[] }) {
  const days = Map.groupBy(meetings.slice(0, MAX_MEETINGS), ({ startedAt }) =>
    formatDay(startedAt),
  );
  return (
    <Card className="gap-0 pb-0 sm:[--card-spacing:--spacing(5)]">
      <CardHeader className="border-b">
        <CardTitle className="font-semibold">
          <h2>Poslední schůzky</h2>
        </CardTitle>
        <CardAction>
          <Link to="/meetings" className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}>
            Všechny
          </Link>
        </CardAction>
      </CardHeader>
      {meetings.length === 0 && (
        <p className="p-5 text-muted-foreground">První zápis se tu objeví za chvíli.</p>
      )}
      {[...days].map(([day, group]) => (
        <section key={day} className="border-b last:border-b-0">
          <h3 className="px-4 pt-4 text-sm font-medium text-muted-foreground first-letter:uppercase sm:px-5">
            {day}
          </h3>
          <ul className="divide-y">
            {group.map((meeting) => (
              <MeetingRow key={meeting.id} meeting={meeting} />
            ))}
          </ul>
        </section>
      ))}
    </Card>
  );
}

function OpenTasks({ finishedMeetings }: { finishedMeetings: number }) {
  const queryClient = useQueryClient();
  // Every finished meeting can bring tasks.
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: ["get", "/api/action-items"] });
  }, [finishedMeetings, queryClient]);
  const { data } = $api.useQuery("get", "/api/action-items", {
    params: { query: { done: "false" } },
  });
  if (data == null) return null;
  const { items } = data;
  return (
    <Card className="sm:[--card-spacing:--spacing(5)]">
      <CardHeader>
        <CardTitle className="font-semibold">
          <h2>Otevřené úkoly</h2>
        </CardTitle>
        {items.length === 0 && (
          <CardDescription>Nic nečeká. Nové úkoly se tu objeví po schůzkách.</CardDescription>
        )}
      </CardHeader>
      {items.length > 0 && (
        <CardContent>
          <TaskList tasks={items.slice(0, MAX_TASKS)} showsMeeting />
          {items.length > MAX_TASKS && (
            <Link
              to="/tasks"
              className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "mt-2 -ml-2.5")}
            >
              Všechny otevřené úkoly
              <ArrowRightIcon data-icon="inline-end" />
            </Link>
          )}
        </CardContent>
      )}
    </Card>
  );
}
