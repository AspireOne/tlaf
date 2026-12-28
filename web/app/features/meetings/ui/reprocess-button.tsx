import { RefreshCwIcon } from "lucide-react";
import { useState } from "react";

import { $api } from "@/shared/api/client";
import { Button } from "@/shared/ui/button";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";

import { PanelAction } from "./panel-header";

import type { components } from "@generated/api/schema";

type Meeting = components["schemas"]["OwnMeeting"];

type Part = "summary" | "transcript";

const TEXTS: Record<Part, { label: string; description: string }> = {
  summary: {
    label: "Přegenerovat zápis",
    description: "Nový zápis nahradí současný i s úkoly, včetně těch odškrtnutých.",
  },
  transcript: {
    label: "Přegenerovat přepis",
    description:
      "Nahrávka se přepíše znovu. Nahradí se přepis i zápis s úkoly, včetně těch odškrtnutých.",
  },
};

/** Makes a part of the meeting again, from the header of its card. */
export function ReprocessButton({ meeting, part }: { meeting: Meeting; part: Part }) {
  const { isPossible, run } = useReprocess(meeting, part);
  const [isConfirming, setIsConfirming] = useState(false);
  const { label } = TEXTS[part];
  return (
    <>
      <PanelAction label={label} disabled={!isPossible} onClick={() => setIsConfirming(true)}>
        <RefreshCwIcon />
      </PanelAction>
      <ConfirmReprocess
        part={isConfirming ? part : null}
        onClose={() => setIsConfirming(false)}
        onConfirm={run}
      />
    </>
  );
}

/** Goes on from the step that produced nothing. The cards with the other buttons may be missing. */
export function RetryButton({ meeting }: { meeting: Meeting }) {
  const part = meeting.transcript.length > 0 ? "summary" : "transcript";
  const { isPossible, run } = useReprocess(meeting, part);
  const [isConfirming, setIsConfirming] = useState(false);
  if (!isPossible) return null;
  return (
    <>
      <Button
        variant="outline"
        // Without notes, there is nothing to lose.
        onClick={() => (meeting.summary == null ? void run() : setIsConfirming(true))}
      >
        <RefreshCwIcon />
        Zkusit znovu
      </Button>
      <ConfirmReprocess
        part={isConfirming ? part : null}
        onClose={() => setIsConfirming(false)}
        onConfirm={run}
      />
    </>
  );
}

function useReprocess({ id, status, transcript, audioDeleted }: Meeting, from: Part) {
  const { mutateAsync } = $api.useMutation("post", "/api/meetings/{meetingId}/reprocess");
  const isProcessed = status === "ready" || status === "failed";
  const hasSource = from === "summary" ? transcript.length > 0 : !audioDeleted;
  return {
    isPossible: isProcessed && hasSource,
    run: () => mutateAsync({ params: { path: { meetingId: id } }, body: { from } }),
  };
}

function ConfirmReprocess({
  part,
  onClose,
  onConfirm,
}: {
  part: Part | null;
  onClose: () => void;
  onConfirm: () => Promise<unknown>;
}) {
  return (
    <ConfirmDialog
      target={part}
      onClose={onClose}
      title={(shown) => `${TEXTS[shown].label}?`}
      description={(shown) => TEXTS[shown].description}
      confirmLabel="Přegenerovat"
      onConfirm={onConfirm}
    />
  );
}
