import { cn } from "cn";
import { CheckIcon } from "lucide-react";

import type { components } from "@generated/api/schema";

type Status = components["schemas"]["MeetingListItem"]["status"];

const STEPS = ["Nahrávání", "Přepis", "Zápis"] as const;

/** The step being worked on; finished meetings are past the last one. */
const CURRENT_STEP: Record<Exclude<Status, "failed">, number> = {
  recording: 0,
  transcribing: 1,
  summarizing: 2,
  ready: STEPS.length,
};

/** How far a meeting is on its way to the notes. */
export function ProcessingSteps({ status }: { status: Status }) {
  if (status === "failed") return null;
  const current = CURRENT_STEP[status];
  return (
    <ol className="flex items-center gap-2 text-sm">
      {STEPS.map((label, index) => (
        <li
          key={label}
          aria-current={index === current ? "step" : undefined}
          className={cn(
            "flex items-center gap-2 transition-colors not-first:before:h-px not-first:before:w-4 not-first:before:bg-border sm:not-first:before:w-8",
            index > current && "text-muted-foreground",
            index === current && "font-medium",
          )}
        >
          {index < current ? (
            <CheckIcon aria-label="hotovo" className="size-4 text-muted-foreground" />
          ) : (
            <span
              aria-hidden
              className={cn(
                "size-2 rounded-full bg-border",
                index === current && "animate-pulse",
                index === current && (current === 0 ? "bg-live" : "bg-foreground"),
              )}
            />
          )}
          {label}
        </li>
      ))}
    </ol>
  );
}
