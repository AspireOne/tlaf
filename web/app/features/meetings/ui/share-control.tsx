import { cn } from "cn";
import { LinkIcon } from "lucide-react";
import { toast } from "sonner";

import { describeShare } from "@/features/meetings/lib/share-access";
import { copyText } from "@/shared/lib/copy-text";
import { Button } from "@/shared/ui/button";
import { HoverCardTrigger } from "@/shared/ui/hover-card";
import { TooltipButton } from "@/shared/ui/tooltip-button";

import { READERS_DELAY_MS, ReadersHoverCard } from "./readers-hover-card";
import { ShareDialog } from "./share-dialog";

import type { components } from "@generated/api/schema";

type Share = components["schemas"]["Share"];

/** Whoever copies the link should know who can open it: before, in the tooltip, and after. */
const LINK_TEXTS: Record<Share["access"], { tooltip: string; copied: string }> = {
  none: { tooltip: "Zkopírovat odkaz pro přidané lidi", copied: "Otevřou ho jen přidaní lidé." },
  members: {
    tooltip: "Zkopírovat odkaz pro lidi s účtem",
    copied: "Otevře ho kdokoli s účtem v Tl;Af.",
  },
  anyone: {
    tooltip: "Zkopírovat odkaz pro kohokoli",
    copied: "Otevře ho kdokoli, i bez přihlášení.",
  },
};

/** Says who can open the meeting, lets its owner change that, and copies the link once it works. */
export function ShareControl({
  meetingId,
  share,
  isRecording,
}: {
  meetingId: string;
  share: Share;
  isRecording: boolean;
}) {
  const { isShared, label, hint, Icon } = describeShare(share);
  return (
    <div className="flex h-12 min-w-0 divide-x overflow-hidden rounded-lg bg-card shadow-xs ring-1 ring-foreground/10 max-sm:flex-1">
      <ReadersHoverCard readers={share.readers}>
        <ShareDialog
          meetingId={meetingId}
          share={share}
          isRecording={isRecording}
          trigger={
            <HoverCardTrigger
              delay={READERS_DELAY_MS}
              render={
                <Button
                  variant="ghost"
                  aria-label={`${label}, změnit sdílení`}
                  className="h-full min-w-0 flex-1 justify-start gap-2.5 rounded-none pr-3.5 pl-2 text-left focus-visible:ring-inset"
                />
              }
            >
              <span
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-md",
                  isShared
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground",
                )}
              >
                <Icon />
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block truncate font-semibold">{label}</span>
                <span className="block truncate text-xs font-normal text-muted-foreground">
                  {hint}
                </span>
              </span>
              <span className="ml-auto pl-3 text-link">{isShared ? "Změnit" : "Sdílet"}</span>
            </HoverCardTrigger>
          }
        />
      </ReadersHoverCard>
      {isShared && (
        <TooltipButton
          variant="ghost"
          label="Zkopírovat odkaz"
          tooltip={LINK_TEXTS[share.access].tooltip}
          side="bottom"
          className="h-full rounded-none px-3.5 focus-visible:ring-inset"
          onClick={() => void copyLink(share)}
        >
          <LinkIcon />
        </TooltipButton>
      )}
    </div>
  );
}

async function copyLink({ url, access }: Share): Promise<void> {
  if (!(await copyText(url))) {
    toast.error("Prohlížeč nedovolil kopírování. Odkaz najdete po kliknutí na Změnit.");
    return;
  }
  const show = access === "anyone" ? toast.warning : toast.success;
  show("Odkaz je zkopírovaný", { description: LINK_TEXTS[access].copied });
}
