import { cn } from "cn";

import { Badge } from "@/shared/ui/badge";

import type { components } from "@generated/api/schema";

type Status = components["schemas"]["MeetingListItem"]["status"];

const LABELS: Record<Exclude<Status, "ready">, string> = {
  recording: "Nahrává se",
  transcribing: "Přepisuje se",
  summarizing: "Píše se zápis",
  failed: "Nezpracováno",
};

/** Says what is still going on with a meeting. A finished one needs no label. */
export function StatusBadge({ status }: { status: Status }) {
  if (status === "ready") return null;
  return (
    <Badge variant={status === "failed" ? "destructive" : "secondary"}>
      {status !== "failed" && (
        <span
          aria-hidden
          className={cn(
            "size-1.5 animate-pulse rounded-full",
            status === "recording" ? "bg-live" : "bg-muted-foreground",
          )}
        />
      )}
      {LABELS[status]}
    </Badge>
  );
}
