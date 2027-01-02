import { cn } from "cn";
import { CheckIcon } from "lucide-react";

import { formatShare } from "@/shared/lib/format";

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
export function ProcessingSteps({
  status,
  progress,
}: {
  status: Status;
  /** The share of the current step that is done, where it is known. */
  progress?: number | undefined;
}) {
  if (status === "failed") return null;
  const current = CURRENT_STEP[status];
  return (
    <ol className="flex items-center gap-2 text-sm">
      {STEPS.map((label, index) => (
        <li
          key={label}
          aria-current={index === current ? "step" : undefined}
          className={cn(
            "flex items-center gap-2 transition-colors not-first:before:h-0.5 not-first:before:w-3 not-first:before:rounded-full sm:not-first:before:w-8",
            index > current
              ? "text-muted-foreground not-first:before:bg-border"
              : "not-first:before:bg-primary",
            index === current && "font-semibold",
          )}
        >
          {index < current ? (
            <span className="grid size-5 place-items-center rounded-full bg-primary text-primary-foreground">
              <CheckIcon aria-label="hotovo" className="size-3 stroke-3" />
            </span>
          ) : (
            <span
              aria-hidden
              className={cn(
                "grid size-5 place-items-center rounded-full border-2 after:size-2 after:rounded-full",
                index === current && "after:animate-pulse",
                index === current &&
                  (current === 0 ? "border-live after:bg-live" : "border-primary after:bg-primary"),
              )}
            />
          )}
          <span className={cn(index !== current && "max-sm:sr-only")}>{label}</span>
          {index === current && progress !== undefined && (
            // As wide with one digit as with two, so that the steps stay still.
            <span className="min-w-9 text-link tabular-nums">{formatShare(progress)}</span>
          )}
        </li>
      ))}
    </ol>
  );
}
