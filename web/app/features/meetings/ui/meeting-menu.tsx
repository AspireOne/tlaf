import { DownloadIcon, EllipsisIcon, ListXIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { meetingName } from "@/features/meetings/lib/meeting-name";
import { $api } from "@/shared/api/client";
import { download } from "@/shared/lib/download";
import { Button } from "@/shared/ui/button";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";

import type { components } from "@generated/api/schema";

type Meeting = components["schemas"]["Meeting"];

/** What else can be done with a meeting. `onGone` leads away from one that is not there anymore. */
export function MeetingMenu({ meeting, onGone }: { meeting: Meeting; onGone: () => void }) {
  const { id: meetingId, title, status, hasAudio, share } = meeting;
  const [deleting, setDeleting] = useState<Meeting | null>(null);
  const remove = $api.useMutation("delete", "/api/meetings/{meetingId}");
  // Not in its item, which is gone as soon as the menu closes.
  const leave = $api.useMutation("delete", "/api/meetings/{meetingId}/readers/{userId}", {
    onSuccess: () => {
      onGone();
      toast.success("Schůzka už není ve vašem seznamu");
    },
  });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" size="icon" className="h-12" aria-label="Další možnosti" />
          }
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          {share == null ? (
            <LeaveItem
              isLeaving={leave.isPending}
              onLeave={(userId) => leave.mutate({ params: { path: { meetingId, userId } } })}
            />
          ) : (
            <>
              <DropdownMenuItem
                disabled={!hasAudio}
                onClick={() =>
                  download(`${meetingName(title)}.m4a`, { url: `/api/meetings/${meetingId}/audio` })
                }
              >
                <DownloadIcon />
                Stáhnout zvuk
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                disabled={status === "recording"}
                onClick={() => setDeleting(meeting)}
              >
                <Trash2Icon />
                Smazat schůzku
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        target={deleting}
        onClose={() => setDeleting(null)}
        title="Smazat schůzku?"
        description="Smaže se nahrávka, přepis i zápis. Sdílený odkaz přestane fungovat. Nejde to vrátit."
        confirmLabel="Smazat"
        onConfirm={() => remove.mutateAsync({ params: { path: { meetingId } } }).then(onGone)}
      />
    </>
  );
}

/** Takes a colleague's meeting off one's own list. */
function LeaveItem({
  isLeaving,
  onLeave,
}: {
  isLeaving: boolean;
  onLeave: (userId: number) => void;
}) {
  const { data: user } = $api.useQuery("get", "/api/me");
  return (
    <DropdownMenuItem
      disabled={user == null || isLeaving}
      onClick={() => user != null && onLeave(user.id)}
    >
      <ListXIcon />
      Odebrat ze seznamu
    </DropdownMenuItem>
  );
}
