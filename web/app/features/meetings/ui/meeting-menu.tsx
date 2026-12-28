import { DownloadIcon, EllipsisIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";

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

import { UNTITLED } from "./title-field";

import type { components } from "@generated/api/schema";

type Meeting = components["schemas"]["OwnMeeting"];

export function MeetingMenu({ meeting, onDeleted }: { meeting: Meeting; onDeleted: () => void }) {
  const { id: meetingId, title, status, hasAudio } = meeting;
  const [deleting, setDeleting] = useState<Meeting | null>(null);
  const remove = $api.useMutation("delete", "/api/meetings/{meetingId}");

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
          <DropdownMenuItem
            disabled={!hasAudio}
            onClick={() =>
              download(`${title ?? UNTITLED}.m4a`, { url: `/api/meetings/${meetingId}/audio` })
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
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        target={deleting}
        onClose={() => setDeleting(null)}
        title={() => "Smazat schůzku?"}
        description="Smaže se nahrávka, přepis i zápis. Sdílený odkaz přestane fungovat. Nejde to vrátit."
        confirmLabel="Smazat"
        onConfirm={() => remove.mutateAsync({ params: { path: { meetingId } } }).then(onDeleted)}
      />
    </>
  );
}
