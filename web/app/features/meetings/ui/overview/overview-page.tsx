import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowRightIcon } from "lucide-react";
import { useEffect, type ReactNode } from "react";

import { isProcessing, POLL_MS } from "@/features/meetings/lib/polling";
import { MeetingDays } from "@/features/meetings/ui/meeting-days";
import { MeetingsSkeleton } from "@/features/meetings/ui/meetings-skeleton";
import { TaskList } from "@/features/meetings/ui/task-list";
import { $api } from "@/shared/api/client";
import { formatToday, greeting } from "@/shared/lib/format";
import { buttonVariants } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { LoadError } from "@/shared/ui/load-error";
import { Page, PageHeader } from "@/shared/ui/page";

import { LatestNotes } from "./latest-notes";
import { OngoingMeetings } from "./ongoing-meetings";

import type { components } from "@generated/api/schema";

type Meeting = components["schemas"]["MeetingListItem"];

const MAX_MEETINGS = 5;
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
    <Page>
      <PageHeader title={greeting(userName)} description={`Je ${formatToday()}.`} />
      {notice}
      {ongoing.length > 0 && <OngoingMeetings meetings={ongoing} />}
      <div className="grid items-start gap-6 lg:gap-8 xl:grid-cols-[minmax(0,1fr)_23rem]">
        <RecentMeetings meetings={finished} />
        <OpenTasks finishedMeetings={finished.length} />
      </div>
    </Page>
  );
}

function RecentMeetings({ meetings }: { meetings: readonly Meeting[] }) {
  // Its row would only repeat what the card above it says.
  const latest = meetings.find(({ overview }) => overview != null);
  const others = meetings.filter((meeting) => meeting !== latest).slice(0, MAX_MEETINGS);
  return (
    <div className="flex min-w-0 flex-col gap-6 lg:gap-8">
      {latest != null && <LatestNotes meeting={latest} />}
      <section className="flex flex-col gap-5">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">
            {latest == null ? "Poslední schůzky" : "Další schůzky"}
          </h2>
          <Link to="/meetings" className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}>
            Všechny
            <ArrowRightIcon data-icon="inline-end" />
          </Link>
        </div>
        {others.length === 0 && (
          <p className="text-muted-foreground">
            {latest == null
              ? "První zápis se tu objeví za chvíli."
              : "Zatím žádné. Každý další nahraný hovor přibude sem."}
          </p>
        )}
        <MeetingDays meetings={others} />
      </section>
    </div>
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
    <Card>
      <CardHeader>
        <CardTitle>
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
