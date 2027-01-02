import { settings } from "@tlaf/settings";
import { RefreshCwIcon } from "lucide-react";
import { useState } from "react";

import { $api } from "@/shared/api/client";
import { Button } from "@/shared/ui/button";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import { SegmentedControl } from "@/shared/ui/segmented-control";
import { TooltipButton } from "@/shared/ui/tooltip-button";

import type { components } from "@generated/api/schema";

type Meeting = components["schemas"]["Meeting"];

type Part = "summary" | "transcript";

const TEXTS: Record<Part, { label: string; description: string }> = {
  summary: {
    label: "Přegenerovat zápis",
    description: "Nový zápis nahradí současný i s akčními body, včetně těch odškrtnutých.",
  },
  transcript: {
    label: "Přegenerovat přepis",
    description:
      "Nahrávka se přepíše znovu. Dosavadní přepis i zápis s akčními body, včetně těch odškrtnutých, se nahradí.",
  },
};

const MODELS = settings.transcription.models.map(({ id, name }) => ({ value: id, label: name }));

type ModelId = (typeof MODELS)[number]["value"];

/** What made the transcript. Says nothing about a model that is not offered anymore. */
export function TranscriptionModelName({ id }: { id: string | null }) {
  const model = MODELS.find(({ value }) => value === id);
  return model && <span className="mr-1 text-sm text-muted-foreground">{model.label}</span>;
}

/** Makes a part of the meeting again, from the header of its card. */
export function ReprocessButton({ meeting, part }: { meeting: Meeting; part: Part }) {
  const { isPossible, run } = useReprocess(meeting, part);
  const [isConfirming, setIsConfirming] = useState(false);
  const { label } = TEXTS[part];
  return (
    <>
      <TooltipButton label={label} disabled={!isPossible} onClick={() => setIsConfirming(true)}>
        <RefreshCwIcon />
      </TooltipButton>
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
  const { isPossible, isPending, run } = useReprocess(meeting, part);
  const [isConfirming, setIsConfirming] = useState(false);
  // Without notes, there is nothing to lose. A transcript still offers its choice of model.
  const isImmediate = part === "summary" && meeting.summary == null;
  if (!isPossible) return null;
  return (
    <>
      <Button
        variant="outline"
        disabled={isPending}
        onClick={() => (isImmediate ? void run().catch(() => undefined) : setIsConfirming(true))}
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
  const { mutateAsync, isPending } = $api.useMutation(
    "post",
    "/api/meetings/{meetingId}/reprocess",
  );
  const isProcessed = status === "ready" || status === "failed";
  const hasSource = from === "summary" ? transcript.length > 0 : !audioDeleted;
  return {
    isPossible: isProcessed && hasSource,
    isPending,
    /** Without a model, the server takes the one it uses for new meetings. */
    run: (transcriptionModel?: ModelId) =>
      mutateAsync({
        params: { path: { meetingId: id } },
        body: from === "summary" ? { from } : { from, transcriptionModel },
      }),
  };
}

function ConfirmReprocess({
  part,
  onClose,
  onConfirm,
}: {
  part: Part | null;
  onClose: () => void;
  onConfirm: (transcriptionModel?: ModelId) => Promise<unknown>;
}) {
  const [model, setModel] = useState<ModelId>();
  // Asks on every opening: an administrator may have changed the default meanwhile.
  const { data } = $api.useQuery("get", "/api/server/settings", undefined, {
    enabled: part === "transcript",
  });
  const shownModel = model ?? data?.transcriptionModel;
  return (
    <ConfirmDialog
      target={part}
      onClose={() => {
        setModel(undefined);
        onClose();
      }}
      title={(shown) => `${TEXTS[shown].label}?`}
      description={(shown) => TEXTS[shown].description}
      confirmLabel="Přegenerovat"
      onConfirm={() => onConfirm(shownModel)}
    >
      {part === "transcript" && shownModel != null && (
        <SegmentedControl
          label="Model pro přepis"
          options={MODELS}
          value={shownModel}
          onValueChange={setModel}
          className="w-full *:flex-auto"
        />
      )}
    </ConfirmDialog>
  );
}
