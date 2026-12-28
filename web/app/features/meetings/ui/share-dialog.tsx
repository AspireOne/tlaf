import { CheckIcon, LinkIcon, MicIcon } from "lucide-react";
import { useState, type ReactElement } from "react";

import { describeShare } from "@/features/meetings/lib/share-access";
import { $api } from "@/shared/api/client";
import { copyText } from "@/shared/lib/copy-text";
import { Button } from "@/shared/ui/button";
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
import { RadioGroup, RadioGroupItem } from "@/shared/ui/radio-group";

import { ShareReaders } from "./share-readers";

import type { components } from "@generated/api/schema";

type Share = components["schemas"]["Share"];

const ACCESS: { value: Share["access"]; label: string; description: string }[] = [
  {
    value: "none",
    label: "Vypnutý",
    description: "Funguje jen vám a lidem, které jste přidali.",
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
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Sdílet schůzku</DialogTitle>
          <DialogDescription>Přístup můžete kdykoli změnit nebo zrušit.</DialogDescription>
        </DialogHeader>
        {isRecording && (
          <Notice icon={<MicIcon />} title="Schůzka se ještě nahrává">
            Kdo k ní má přístup, uvidí i to, co v ní teprve zazní.
          </Notice>
        )}
        <ShareReaders meetingId={meetingId} readers={share.readers} />
        <h3 id="share-link-access" className="-mb-2 font-medium">
          Odkaz
        </h3>
        <RadioGroup
          aria-labelledby="share-link-access"
          value={access}
          // One change at a time. Two at once could arrive the other way round, and one that waits
          // is lost with the page: either would leave a link open that its owner has just closed.
          readOnly={setAccess.isPending}
          aria-busy={setAccess.isPending}
          onValueChange={(value: Share["access"]) =>
            setAccess.mutate({ params: { path: { meetingId } }, body: { access: value } })
          }
          className="gap-1 transition-opacity aria-busy:opacity-60"
        >
          {ACCESS.map(({ value, label, description }) => (
            <label
              key={value}
              htmlFor={`access-${value}`}
              className="flex cursor-pointer gap-3 rounded-lg p-2.5 hover:bg-muted has-data-checked:bg-muted"
            >
              <RadioGroupItem id={`access-${value}`} value={value} className="mt-1" />
              <span>
                <span className="block font-medium">{label}</span>
                <span className="block text-sm text-muted-foreground">{description}</span>
              </span>
            </label>
          ))}
        </RadioGroup>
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
