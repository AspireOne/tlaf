import { cn } from "cn";

import { describeShare } from "@/features/meetings/lib/share-access";
import { Button } from "@/shared/ui/button";

import { ShareDialog } from "./share-dialog";
import { SharedBy } from "./shared-by";

import type { components } from "@generated/api/schema";

type Meeting = components["schemas"]["MeetingListItem"];

/** Who else can open a meeting, and a button to change it. In somebody else's, whose it is. */
export function ShareStatus({
  meeting: { id: meetingId, share, status, ownerName },
}: {
  meeting: Meeting;
}) {
  if (share == null) return <SharedBy ownerName={ownerName} />;
  const { isShared, label, Icon } = describeShare(share);
  return (
    <ShareDialog
      meetingId={meetingId}
      share={share}
      isRecording={status === "recording"}
      trigger={
        <Button
          variant="ghost"
          size="xs"
          aria-label={`${label}, změnit sdílení`}
          title="Změnit sdílení"
          className={cn(
            "relative z-1 -my-0.5 -mr-2",
            isShared ? "text-link hover:text-link" : "text-muted-foreground",
          )}
        >
          <Icon />
          {label}
        </Button>
      }
    />
  );
}
