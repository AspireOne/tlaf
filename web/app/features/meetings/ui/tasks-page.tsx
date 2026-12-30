import { ListTodoIcon } from "lucide-react";
import { useState } from "react";

import { matches } from "@/features/meetings/lib/search";
import { $api } from "@/shared/api/client";
import { Card, CardContent } from "@/shared/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/shared/ui/empty";
import { LoadError } from "@/shared/ui/load-error";
import { Page, PageHeader } from "@/shared/ui/page";
import { PageSpinner } from "@/shared/ui/page-spinner";
import { SegmentedControl } from "@/shared/ui/segmented-control";

import { TaskList } from "./task-list";
import { TaskMeeting } from "./task-meeting";

/** What was agreed on in all meetings, by meeting. */
export function TasksPage({ userName }: { userName: string }) {
  const [state, setState] = useState<"open" | "done">("open");
  const [owner, setOwner] = useState<"all" | "mine">("all");
  const showsDone = state === "done";
  const onlyMine = owner === "mine";
  const { data, error: tasksError } = $api.useQuery("get", "/api/action-items", {
    params: { query: { done: showsDone ? "true" : "false" } },
  });
  const { data: meetings, error: meetingsError } = $api.useQuery("get", "/api/meetings");
  const error = tasksError ?? meetingsError;
  const tasks = data?.items.filter((task) => !onlyMine || matches(task.assignee ?? "", userName));
  const tasksOf = Map.groupBy(tasks ?? [], ({ meetingId }) => meetingId);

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
      {tasks == null || meetings == null ? (
        error == null ? (
          <PageSpinner />
        ) : (
          <LoadError error={error} />
        )
      ) : tasks.length === 0 ? (
        <NoTasks showsDone={showsDone} onlyMine={onlyMine} userName={userName} />
      ) : (
        <div className="flex flex-col gap-4">
          {meetings
            .filter(({ id }) => tasksOf.has(id))
            .map((meeting) => (
              <Card key={meeting.id}>
                <CardContent className="grid gap-x-8 gap-y-5 lg:grid-cols-[20rem_minmax(0,1fr)]">
                  <TaskMeeting meeting={meeting} />
                  <div className="max-lg:border-t max-lg:pt-3 lg:border-l lg:pl-8">
                    <TaskList tasks={tasksOf.get(meeting.id) ?? []} />
                  </div>
                </CardContent>
              </Card>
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
