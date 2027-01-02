import { CheckIcon, LinkIcon, MicIcon } from "lucide-react";
import { useState, type ReactElement } from "react";

import { describeShare } from "@/features/meetings/lib/share-access";
import { $api } from "@/shared/api/client";
import { copyText } from "@/shared/lib/copy-text";
import { Button } from "@/shared/ui/button";
import { ChoiceList } from "@/shared/ui/choice-list";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Notice } from "@/shared/ui/notice";

import { ShareReaders } from "./share-readers";

import type { components } from "@generated/api/schema";

type Share = components["schemas"]["Share"];

const ACCESS: { value: Share["access"]; label: string; description: string }[] = [
  {
    value: "none",
    label: "Jen přidaní lidé",
    description: "Nikdo jiný ho neotevře, ani když ho dostane.",
  },
  {
    value: "members",
    label: "Kdokoli s účtem v Tl;Af",
    description: "Kdo dostane odkaz, musí se přihlásit.",
  },
  {
    value: "anyone",
    label: "Kdokoli s odkazem",
    description: "Bez přihlášení. Uvidí zápis i přepis a může si přehrát zvuk.",
  },
];

export function ShareDialog({
  meetingId,
  share,
  isRecording,
  trigger,
}: {
  meetingId: string;
  share: Share;
  isRecording: boolean;
  /** The button that opens it. */
  trigger: ReactElement;
}) {
  const setAccess = $api.useMutation("put", "/api/meetings/{meetingId}/share");
  const access = setAccess.isPending ? setAccess.variables.body.access : share.access;

  return (
    <Dialog>
      <DialogTrigger render={trigger} />
      <DialogContent className="gap-6 p-6 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Sdílet schůzku</DialogTitle>
          <DialogDescription>
            Přidaní lidé ji uvidí mezi svými schůzkami, jen ke čtení.
          </DialogDescription>
        </DialogHeader>
        {isRecording && (
          <Notice icon={<MicIcon />} title="Schůzka se ještě nahrává">
            Kdo k ní má přístup, uvidí i to, co v ní teprve zazní.
          </Notice>
        )}
        <ShareReaders meetingId={meetingId} readers={share.readers} />
        <section className="flex flex-col gap-3 border-t pt-6">
          <h3 id="share-link-access" className="font-medium">
            Kdo může odkaz otevřít
          </h3>
          {/* A change that waits is lost with the page, and would leave a link open that its owner has
              just closed. So the list takes no other one meanwhile. */}
          <ChoiceList
            labelledBy="share-link-access"
            choices={ACCESS}
            value={access}
            isSaving={setAccess.isPending}
            onValueChange={(value) =>
              setAccess.mutate({ params: { path: { meetingId } }, body: { access: value } })
            }
          />
        </section>
        {/* What the server has confirmed, not what was just picked. */}
        <CopyLinkButton url={share.url} disabled={!describeShare(share).isShared} />
      </DialogContent>
    </Dialog>
  );
}

function CopyLinkButton({ url, disabled }: { url: string; disabled: boolean }) {
  const [isCopied, setIsCopied] = useState<boolean | null>(null);
  if (isCopied === false && !disabled) {
    return (
      <div className="space-y-1.5">
        <label htmlFor="share-link" className="text-sm">
          Prohlížeč nedovolil kopírování. Zkopírujte odkaz ručně:
        </label>
        <Input id="share-link" readOnly value={url} onFocus={(event) => event.target.select()} />
      </div>
    );
  }
  return (
    <Button disabled={disabled} onClick={() => void copyText(url).then(setIsCopied)}>
      {isCopied ? <CheckIcon /> : <LinkIcon />}
      {isCopied ? "Odkaz je zkopírovaný" : "Zkopírovat odkaz"}
    </Button>
  );
}
