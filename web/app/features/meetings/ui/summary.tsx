import { cn } from "cn";
import { CopyIcon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";

import { speakerTextColor, type Speaker } from "@/features/meetings/lib/speakers";
import { actionItemsToMarkdown } from "@/features/meetings/lib/summary-text";
import { copyText } from "@/shared/lib/copy-text";
import { Checkbox } from "@/shared/ui/checkbox";
import { TooltipButton } from "@/shared/ui/tooltip-button";

import { Timestamp } from "./timestamp";

import type { components } from "@generated/api/schema";

type ActionItem = components["schemas"]["ActionItem"];

export function Summary({
  summary: { overview, topics, actionItems },
  speakers,
  onPlay,
  onToggle,
}: {
  summary: components["schemas"]["Summary"];
  speakers: ReadonlyMap<string, Speaker>;
  onPlay: ((ms: number) => void) | null;
  /** Null for visitors, who only see what is done. */
  onToggle: ((item: ActionItem) => Promise<unknown>) | null;
}) {
  return (
    <div className="flex max-w-3xl flex-col gap-6.75 text-reading text-pretty">
      <p className="text-prose">{overview}</p>
      {actionItems.length > 0 && (
        <section className="rounded-lg bg-link-faint p-4 sm:p-5">
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-xl font-semibold">Akční body</h2>
            <TooltipButton
              label="Zkopírovat akční body"
              className="-my-1.5 -mr-2"
              onClick={() => void copyActionItems(actionItems)}
            >
              <CopyIcon />
            </TooltipButton>
          </div>
          <ul className="flex flex-col gap-2">
            {actionItems.map((item) => (
              <ActionItemRow
                key={item.id}
                item={item}
                assigneeColor={
                  item.assignee == null ? undefined : speakers.get(item.assignee)?.color
                }
                onPlay={onPlay}
                onToggle={onToggle}
              />
            ))}
          </ul>
        </section>
      )}
      {topics.map(({ heading, points }, index) => (
        <section key={heading}>
          <h2 className="mb-2.5 text-xl font-semibold">
            {index + 1}. {heading}
          </h2>
          <ul className="flex flex-col gap-1.5">
            {points.map(({ text, atMs }) => (
              <li key={`${atMs}-${text}`} className="flex gap-3 text-prose">
                <span
                  aria-hidden
                  className="mt-[0.73em] size-1.25 shrink-0 rounded-full bg-primary/70"
                />
                <span>
                  {text} <Timestamp ms={atMs} onPlay={onPlay} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

async function copyActionItems(actionItems: readonly ActionItem[]) {
  if (await copyText(actionItemsToMarkdown(actionItems)))
    toast.success("Akční body jsou zkopírované");
  else toast.error("Prohlížeč nedovolil kopírování. Označte akční body a zkopírujte je ručně.");
}

function ActionItemRow({
  item,
  assigneeColor,
  onPlay,
  onToggle,
}: {
  item: ActionItem;
  /** Undefined for somebody who did not speak. */
  assigneeColor: string | undefined;
  onPlay: ((ms: number) => void) | null;
  onToggle: ((item: ActionItem) => Promise<unknown>) | null;
}) {
  const id = useId();
  const [isChanging, setIsChanging] = useState(false);
  // Shown at once; the meeting is read again only after the server has saved it.
  const done = isChanging ? !item.done : item.done;

  async function toggle() {
    if (onToggle == null) return;
    setIsChanging(true);
    // The query client shows the error.
    await onToggle(item).catch(() => undefined);
    setIsChanging(false);
  }

  return (
    <li className="flex gap-3 text-prose">
      <Checkbox
        id={id}
        className="mt-[0.3em]"
        checked={done}
        disabled={onToggle == null}
        readOnly={isChanging}
        onCheckedChange={() => void toggle()}
      />
      <span>
        <label
          htmlFor={id}
          className={cn(done && "text-muted-foreground line-through decoration-1")}
        >
          {item.text}
        </label>
        {item.assignee != null && (
          <span className="text-muted-foreground">
            {" "}
            <span className="whitespace-nowrap">
              (
              <span className="font-semibold" style={{ color: speakerTextColor(assigneeColor) }}>
                {item.assignee}
              </span>
              )
            </span>
          </span>
        )}{" "}
        <Timestamp ms={item.atMs} onPlay={onPlay} />
      </span>
    </li>
  );
}
