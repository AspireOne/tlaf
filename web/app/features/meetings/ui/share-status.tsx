import { cn } from "cn";

import { SHARE_ACCESS } from "@/features/meetings/lib/share-access";
import { Button } from "@/shared/ui/button";

import { ShareDialog } from "./share-dialog";

import type { components } from "@generated/api/schema";

type Share = components["schemas"]["Share"];

/** Who else can open a meeting, and a button to change it. A shared one stands out. */
export function ShareStatus({ meetingId, share }: { meetingId: string; share: Share }) {
  const { label, Icon } = SHARE_ACCESS[share.access];
  return (
    <ShareDialog
      meetingId={meetingId}
      share={share}
      trigger={
        <Button
          variant="ghost"
          size="xs"
          aria-label={`${label}, změnit sdílení`}
          title="Změnit sdílení"
          className={cn(
            "relative z-1 -my-0.5 -mr-2",
            share.access === "none" ? "text-muted-foreground" : "text-link hover:text-link",
          )}
        >
          <Icon />
          {label}
        </Button>
      }
    />
  );
}
