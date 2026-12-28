import { CopyIcon, DownloadIcon } from "lucide-react";
import { toast } from "sonner";

import { copyText } from "@/shared/lib/copy-text";
import { download } from "@/shared/lib/download";
import { Button } from "@/shared/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";

import type { ReactNode } from "react";

/** The top of a card with a text people may want to take elsewhere. */
export function PanelHeader({
  id,
  title,
  fileName,
  toText,
  action,
}: {
  id?: string;
  title: "Zápis" | "Přepis";
  fileName: string;
  toText: () => string;
  /** What else can be done with the text. */
  action?: ReactNode;
}) {
  const what = title.toLowerCase();
  async function copy() {
    if (await copyText(toText())) toast.success(`${title} je zkopírovaný`);
    else toast.error(`Prohlížeč nedovolil kopírování. ${title} si můžete stáhnout.`);
  }
  return (
    <div className="flex items-center gap-1 border-b py-1.5 pr-2 pl-(--card-spacing)">
      <h2 id={id} className="mr-auto text-lg font-semibold">
        {title}
      </h2>
      {action}
      <PanelAction label={`Zkopírovat ${what}`} onClick={() => void copy()}>
        <CopyIcon />
      </PanelAction>
      <PanelAction
        label={`Stáhnout ${what}`}
        onClick={() => download(fileName, { text: toText() })}
      >
        <DownloadIcon />
      </PanelAction>
    </div>
  );
}

export function PanelAction({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={label}
            disabled={disabled}
            onClick={onClick}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
