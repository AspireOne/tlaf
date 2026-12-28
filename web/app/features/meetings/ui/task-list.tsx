import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { XIcon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";

import { meetingName } from "@/features/meetings/lib/meeting-name";
import { timestampVariants } from "@/features/meetings/lib/timestamp-variants";
import { $api } from "@/shared/api/client";
import { formatTimestamp } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";

import type { components } from "@generated/api/schema";

type Task = components["schemas"]["MeetingActionItem"];

/** Tasks to check off away from their meeting. Each leads to the moment it was agreed on. */
export function TaskList({
  tasks,
  showsMeeting = false,
}: {
  tasks: readonly Task[];
  /** Whether each task names its meeting, where the list does not. */
  showsMeeting?: boolean;
}) {
  const setDone = $api.useMutation("put", "/api/meetings/{meetingId}/action-items/{actionItemId}");
  const remove = $api.useMutation(
    "delete",
    "/api/meetings/{meetingId}/action-items/{actionItemId}",
  );
  const [removing, setRemoving] = useState<Task | null>(null);
  const pathOf = ({ id, meetingId }: Task) => ({ path: { meetingId, actionItemId: id } });

  function toggle(task: Task) {
    const set = (done: boolean) => setDone.mutateAsync({ params: pathOf(task), body: { done } });
    void set(!task.done).then(
      // It leaves this list, so a wrong click could not be taken back otherwise.
      () =>
        toast(task.done ? "Úkol je zase otevřený" : "Úkol je hotový", {
          action: { label: "Vrátit", onClick: () => void set(task.done).catch(() => undefined) },
        }),
      () => undefined,
    );
  }

  return (
    <>
      <ul className="flex flex-col">
        {tasks.map((task) => (
          <TaskRow
            key={task.id}
            task={task}
            showsMeeting={showsMeeting}
            isChanging={setDone.isPending && setDone.variables.params.path.actionItemId === task.id}
            onToggle={() => toggle(task)}
            onRemove={() => setRemoving(task)}
          />
        ))}
      </ul>
      <ConfirmDialog
        target={removing}
        onClose={() => setRemoving(null)}
        title="Odebrat úkol?"
        description={({ text }) => `„${text}“ zmizí i ze zápisu. Nejde to vrátit.`}
        confirmLabel="Odebrat"
        onConfirm={(task) => remove.mutateAsync({ params: pathOf(task) })}
      />
    </>
  );
}

function TaskRow({
  task: { text, assignee, atMs, done, meetingId, meetingTitle },
  showsMeeting,
  isChanging,
  onToggle,
  onRemove,
}: {
  task: Task;
  showsMeeting: boolean;
  isChanging: boolean;
  onToggle: () => void;
  onRemove: () => void;
}) {
  const id = useId();
  return (
    <li className="group/task -mx-2 flex animate-in gap-3 rounded-lg px-2 py-2.5 transition-colors fade-in hover:bg-link-soft/50">
      <Checkbox
        id={id}
        className="mt-0.5"
        // Shown at once; the list is read again only after the server has saved it.
        checked={isChanging ? !done : done}
        onCheckedChange={onToggle}
      />
      <div className="min-w-0 flex-1 text-sm leading-snug">
        <label
          htmlFor={id}
          className={cn(
            "font-medium",
            (done || isChanging) && "text-muted-foreground line-through",
          )}
        >
          {text}
        </label>
        <p className="mt-1.5 flex items-center gap-2 text-muted-foreground">
          <Link
            to="/meetings/$meetingId"
            params={{ meetingId }}
            search={{ at: atMs }}
            aria-label={`Otevřít schůzku v čase ${formatTimestamp(atMs)}`}
            className={timestampVariants()}
          >
            {formatTimestamp(atMs)}
          </Link>
          <span className="truncate">
            {[assignee, showsMeeting && meetingName(meetingTitle)].filter(Boolean).join(", ")}
          </span>
        </p>
      </div>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={`Odebrat úkol: ${text}`}
        title="Odebrat, není to úkol"
        className="text-muted-foreground opacity-0 group-hover/task:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
        onClick={onRemove}
      >
        <XIcon />
      </Button>
    </li>
  );
}
