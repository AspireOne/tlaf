import { CopyIcon, EllipsisIcon, RefreshCwIcon, SparklesIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { summaryToMarkdown } from "@/features/meetings/lib/summary-text";
import { $api } from "@/shared/api/client";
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
  const { id: meetingId, title, status, summary, transcript, audioDeleted } = meeting;
  const [deleting, setDeleting] = useState<Meeting | null>(null);
  const reprocess = $api.useMutation("post", "/api/meetings/{meetingId}/reprocess");
  const remove = $api.useMutation("delete", "/api/meetings/{meetingId}");
  const params = { path: { meetingId } };
  const isProcessed = status === "ready" || status === "failed";

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="outline" size="icon" aria-label="Další možnosti" />}
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuItem
            disabled={summary == null}
            onClick={() => {
              if (summary == null) return;
              void navigator.clipboard
                .writeText(summaryToMarkdown(title ?? UNTITLED, summary))
                .then(() => toast.success("Zápis je zkopírovaný"));
            }}
          >
            <CopyIcon />
            Zkopírovat zápis
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!isProcessed || transcript.length === 0}
            onClick={() => reprocess.mutate({ params, body: { from: "summary" } })}
          >
            <SparklesIcon />
            Vytvořit zápis znovu
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!isProcessed || audioDeleted}
            onClick={() => reprocess.mutate({ params, body: { from: "transcript" } })}
          >
            <RefreshCwIcon />
            Přepsat nahrávku znovu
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
        onConfirm={async () => {
          await remove.mutateAsync({ params });
          onDeleted();
        }}
      />
    </>
  );
}
