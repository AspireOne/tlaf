import { Link } from "@tanstack/react-router";
import { ListTodoIcon } from "lucide-react";
import { useState } from "react";

import { matches } from "@/features/meetings/lib/search";
import { $api } from "@/shared/api/client";
import { formatDay } from "@/shared/lib/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/shared/ui/empty";
import { LoadError } from "@/shared/ui/load-error";
import { PageSpinner } from "@/shared/ui/page-spinner";
import { Tabs, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/shared/ui/toggle-group";

import { TaskList } from "./task-list";
import { UNTITLED } from "./title-field";

import type { components } from "@generated/api/schema";

type Task = components["schemas"]["MeetingActionItem"];

/** What was agreed on in all meetings, by meeting. */
export function TasksPage({ userName }: { userName: string }) {
  const [showsDone, setShowsDone] = useState(false);
  const [onlyMine, setOnlyMine] = useState(false);
  const { data, error } = $api.useQuery("get", "/api/action-items", {
    params: { query: { done: showsDone ? "true" : "false" } },
  });
  const tasks = data?.items.filter((task) => !onlyMine || matches(task.assignee ?? "", userName));

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <title>Úkoly · Tl;Af</title>
      <h1 className="text-3xl font-semibold">Úkoly</h1>
      <div className="mt-5 mb-6 flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={showsDone ? "done" : "open"}
          onValueChange={(value) => setShowsDone(value === "done")}
        >
          <TabsList>
            <TabsTrigger value="open">Otevřené</TabsTrigger>
            <TabsTrigger value="done">Hotové</TabsTrigger>
          </TabsList>
        </Tabs>
        <ToggleGroup
          aria-label="Čí úkoly"
          variant="outline"
          spacing={0}
          value={[onlyMine ? "mine" : "all"]}
          onValueChange={([next]) => next != null && setOnlyMine(next === "mine")}
        >
          <ToggleGroupItem value="all">Všechny</ToggleGroupItem>
          <ToggleGroupItem value="mine">Jen moje</ToggleGroupItem>
        </ToggleGroup>
      </div>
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
    </div>
  );
}

function MeetingTasks({ tasks }: { tasks: readonly Task[] }) {
  const [first] = tasks;
  if (first == null) return null;
  return (
    <Card className="sm:[--card-spacing:--spacing(5)]">
      <CardHeader>
        <CardTitle className="font-semibold">
          <h2>
            <Link
              to="/meetings/$meetingId"
              params={{ meetingId: first.meetingId }}
              className="rounded-sm outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {first.meetingTitle ?? UNTITLED}
            </Link>
          </h2>
        </CardTitle>
        <CardDescription className="first-letter:uppercase">
          {formatDay(first.meetingStartedAt)}
        </CardDescription>
      </CardHeader>
      <CardContent>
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
            ? `Tady jsou úkoly, které si v hovoru vzal účastník jménem ${userName}. Jméno musí odpovídat tomu v Google Meet; změníte ho v nastavení.`
            : "Úkoly, na kterých se v hovorech dohodnete, se tu objeví samy."}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
