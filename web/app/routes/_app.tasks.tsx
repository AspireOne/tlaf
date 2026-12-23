import { createFileRoute } from "@tanstack/react-router";

import { TasksPage } from "@/features/meetings/ui/tasks-page";
import { $api } from "@/shared/api/client";

export const Route = createFileRoute("/_app/tasks")({ component: TasksRoute });

function TasksRoute() {
  const { data: user } = $api.useQuery("get", "/api/me");
  return user != null && <TasksPage userName={user.name} />;
}
