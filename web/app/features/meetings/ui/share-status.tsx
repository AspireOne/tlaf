import { cn } from "cn";

import { describeShare } from "@/features/meetings/lib/share-access";
import { Button } from "@/shared/ui/button";
import { HoverCardTrigger } from "@/shared/ui/hover-card";

import { READERS_DELAY_MS, ReadersHoverCard } from "./readers-hover-card";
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
    <ReadersHoverCard readers={share.readers}>
      <ShareDialog
        meetingId={meetingId}
        share={share}
        isRecording={status === "recording"}
        trigger={
          <HoverCardTrigger
            delay={READERS_DELAY_MS}
            render={
              <Button
                variant="outline"
                size="xs"
                aria-label={`${label}, změnit sdílení`}
                title={share.readers.length === 0 ? "Změnit sdílení" : undefined}
                className={cn(
                  "relative z-1 -my-0.5 font-semibold",
                  isShared ? "text-link hover:text-link" : "text-muted-foreground",
                )}
              />
            }
          >
            <Icon />
            {label}
          </HoverCardTrigger>
        }
      />
    </ReadersHoverCard>
  );
}
