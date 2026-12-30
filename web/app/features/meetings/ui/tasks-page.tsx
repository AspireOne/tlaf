import { Link } from "@tanstack/react-router";
import { ListTodoIcon } from "lucide-react";
import { useState } from "react";

import { meetingName } from "@/features/meetings/lib/meeting-name";
import { matches } from "@/features/meetings/lib/search";
import { $api } from "@/shared/api/client";
import { formatDay } from "@/shared/lib/format";
import { Card, CardContent } from "@/shared/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/shared/ui/empty";
import { LoadError } from "@/shared/ui/load-error";
import { Page, PageHeader } from "@/shared/ui/page";
import { PageSpinner } from "@/shared/ui/page-spinner";
import { SegmentedControl } from "@/shared/ui/segmented-control";

import { TaskList } from "./task-list";

import type { components } from "@generated/api/schema";

type Task = components["schemas"]["MeetingActionItem"];

/** What was agreed on in all meetings, by meeting. */
export function TasksPage({ userName }: { userName: string }) {
  const [state, setState] = useState<"open" | "done">("open");
  const [owner, setOwner] = useState<"all" | "mine">("all");
  const showsDone = state === "done";
  const onlyMine = owner === "mine";
  const { data, error } = $api.useQuery("get", "/api/action-items", {
    params: { query: { done: showsDone ? "true" : "false" } },
  });
  const tasks = data?.items.filter((task) => !onlyMine || matches(task.assignee ?? "", userName));

  return (
    <Page>
      <title>Úkoly · Tl;Af</title>
      <PageHeader title="Úkoly" description="Na čem jste se v hovorech dohodli.">
        <div className="flex flex-wrap gap-3">
          <SegmentedControl
            label="Čí úkoly"
            options={[
              { value: "all", label: "Všechny" },
              { value: "mine", label: "Jen moje" },
            ]}
            value={owner}
            onValueChange={setOwner}
          />
          <SegmentedControl
            label="Stav úkolů"
            options={[
              { value: "open", label: "Otevřené" },
              { value: "done", label: "Hotové" },
            ]}
            value={state}
            onValueChange={setState}
          />
        </div>
      </PageHeader>
      {tasks == null ? (
        error == null ? (
          <PageSpinner />
        ) : (
          <LoadError error={error} />
        )
      ) : tasks.length === 0 ? (
        <NoTasks showsDone={showsDone} onlyMine={onlyMine} userName={userName} />
      ) : (
        <div className="flex flex-col gap-4">
          {[...Map.groupBy(tasks, ({ meetingId }) => meetingId)].map(([meetingId, group]) => (
            <MeetingTasks key={meetingId} tasks={group} />
          ))}
          {data?.hasMore === true && (
            <p className="text-center text-sm text-muted-foreground">
              Starší úkoly najdete u jednotlivých schůzek.
            </p>
          )}
        </div>
      )}
    </Page>
  );
}

function MeetingTasks({ tasks }: { tasks: readonly Task[] }) {
  const [first] = tasks;
  if (first == null) return null;
  return (
    <Card>
      <CardContent className="grid gap-x-10 gap-y-3 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <div className="lg:py-2">
          <h2 className="text-lg leading-snug font-semibold text-balance">
            <Link
              to="/meetings/$meetingId"
              params={{ meetingId: first.meetingId }}
              className="rounded-sm underline decoration-1 underline-offset-4 outline-none hover:text-link focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {meetingName(first.meetingTitle)}
            </Link>
          </h2>
          <p className="mt-1 text-muted-foreground first-letter:uppercase">
            {formatDay(first.meetingStartedAt)}
          </p>
        </div>
        <TaskList tasks={tasks} />
      </CardContent>
    </Card>
  );
}

function NoTasks({
  showsDone,
  onlyMine,
  userName,
}: {
  showsDone: boolean;
  onlyMine: boolean;
  userName: string;
}) {
  return (
    <Empty className="border py-16">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <ListTodoIcon />
        </EmptyMedia>
        <EmptyTitle>{showsDone ? "Zatím nic hotového" : "Žádné otevřené úkoly"}</EmptyTitle>
        <EmptyDescription>
          {onlyMine
            ? `Tady jsou úkoly, které si v hovoru vzal účastník jménem ${userName}. Jméno je z vašeho účtu Google a musí odpovídat tomu v Google Meet.`
            : "Úkoly, na kterých se v hovorech dohodnete, se tu objeví samy."}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
