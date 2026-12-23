import {
  CopyIcon,
  DownloadIcon,
  EllipsisIcon,
  RefreshCwIcon,
  SparklesIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { summaryToMarkdown, transcriptToText } from "@/features/meetings/lib/summary-text";
import { $api } from "@/shared/api/client";
import { copyText } from "@/shared/lib/copy-text";
import { download } from "@/shared/lib/download";
import { Button } from "@/shared/ui/button";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";

import { UNTITLED } from "./title-field";

import type { components } from "@generated/api/schema";

type Meeting = components["schemas"]["OwnMeeting"];

type Action = "summary" | "transcript" | "delete";

const CONFIRMATIONS: Record<Action, { title: string; description: string; confirmLabel: string }> =
  {
    summary: {
      title: "Vytvořit zápis znovu?",
      description: "Nový zápis nahradí současný i s úkoly, včetně těch odškrtnutých.",
      confirmLabel: "Vytvořit znovu",
    },
    transcript: {
      title: "Přepsat nahrávku znovu?",
      description: "Nahradí se přepis i zápis s úkoly, včetně těch odškrtnutých.",
      confirmLabel: "Přepsat znovu",
    },
    delete: {
      title: "Smazat schůzku?",
      description:
        "Smaže se nahrávka, přepis i zápis. Sdílený odkaz přestane fungovat. Nejde to vrátit.",
      confirmLabel: "Smazat",
    },
  };

export function MeetingMenu({ meeting, onDeleted }: { meeting: Meeting; onDeleted: () => void }) {
  const { id: meetingId, title, status, summary, transcript, hasAudio, audioDeleted } = meeting;
  const [confirming, setConfirming] = useState<Action | null>(null);
  const reprocess = $api.useMutation("post", "/api/meetings/{meetingId}/reprocess");
  const remove = $api.useMutation("delete", "/api/meetings/{meetingId}");
  const params = { path: { meetingId } };
  const name = title ?? UNTITLED;
  const isProcessed = status === "ready" || status === "failed";

  const run: Record<Action, () => Promise<unknown>> = {
    summary: () => reprocess.mutateAsync({ params, body: { from: "summary" } }),
    transcript: () => reprocess.mutateAsync({ params, body: { from: "transcript" } }),
    delete: () => remove.mutateAsync({ params }).then(onDeleted),
  };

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
              if (summary != null) void copyNotes(name, summary);
            }}
          >
            <CopyIcon />
            Zkopírovat zápis
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <DownloadIcon />
              Stáhnout
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuItem
                disabled={summary == null}
                onClick={() => {
                  if (summary == null) return;
                  download(`${name}.md`, { text: summaryToMarkdown(name, summary) });
                }}
              >
                Zápis
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={transcript.length === 0}
                onClick={() =>
                  download(`${name}.txt`, { text: transcriptToText(name, transcript) })
                }
              >
                Přepis
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!hasAudio}
                onClick={() => download(`${name}.m4a`, { url: `/api/meetings/${meetingId}/audio` })}
              >
                Zvuk
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={!isProcessed || transcript.length === 0}
            onClick={() => (summary == null ? void run.summary() : setConfirming("summary"))}
          >
            <SparklesIcon />
            Vytvořit zápis znovu
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!isProcessed || audioDeleted}
            onClick={() => (summary == null ? void run.transcript() : setConfirming("transcript"))}
          >
            <RefreshCwIcon />
            Přepsat nahrávku znovu
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            disabled={status === "recording"}
            onClick={() => setConfirming("delete")}
          >
            <Trash2Icon />
            Smazat schůzku
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        target={confirming}
        onClose={() => setConfirming(null)}
        title={(action) => CONFIRMATIONS[action].title}
        description={(action) => CONFIRMATIONS[action].description}
        confirmLabel={(action) => CONFIRMATIONS[action].confirmLabel}
        onConfirm={(action) => run[action]()}
      />
    </>
  );
}

async function copyNotes(name: string, summary: NonNullable<Meeting["summary"]>): Promise<void> {
  if (await copyText(summaryToMarkdown(name, summary))) toast.success("Zápis je zkopírovaný");
  else toast.error("Prohlížeč nedovolil kopírování. Zápis si můžete stáhnout.");
}
