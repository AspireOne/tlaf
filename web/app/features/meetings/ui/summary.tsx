import { cn } from "cn";
import { useId, useState } from "react";

import { Checkbox } from "@/shared/ui/checkbox";

import { Timestamp } from "./timestamp";

import type { components } from "@generated/api/schema";

type ActionItem = components["schemas"]["ActionItem"];

export function Summary({
  summary: { overview, topics, actionItems },
  onPlay,
  onToggle,
}: {
  summary: components["schemas"]["Summary"];
  onPlay: ((ms: number) => void) | null;
  /** Null for visitors, who only see what is done. */
  onToggle: ((item: ActionItem) => Promise<unknown>) | null;
}) {
  return (
    <div className="flex max-w-3xl flex-col gap-8 text-pretty">
      <p className="text-lg leading-relaxed">{overview}</p>
      {actionItems.length > 0 && (
        <section className="rounded-lg bg-link-soft/60 p-4 sm:p-5">
          <h2 className="mb-3 text-xl font-semibold">Úkoly</h2>
          <ul className="flex flex-col gap-2.5">
            {actionItems.map((item) => (
              <ActionItemRow key={item.id} item={item} onPlay={onPlay} onToggle={onToggle} />
            ))}
          </ul>
        </section>
      )}
      {topics.map(({ heading, points }) => (
        <section key={heading}>
          <h2 className="mb-3 text-xl font-semibold">{heading}</h2>
          <ul className="flex flex-col gap-2.5">
            {points.map(({ text, atMs }) => (
              <li key={`${atMs}-${text}`} className="flex gap-3 leading-relaxed">
                <span
                  aria-hidden
                  className="mt-[0.7em] size-1.5 shrink-0 rounded-full bg-primary/50"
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

function ActionItemRow({
  item,
  onPlay,
  onToggle,
}: {
  item: ActionItem;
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
    <li className="flex gap-3 leading-relaxed">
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
        {item.assignee != null && <span className="text-muted-foreground"> ({item.assignee})</span>}{" "}
        <Timestamp ms={item.atMs} onPlay={onPlay} />
      </span>
    </li>
  );
}
