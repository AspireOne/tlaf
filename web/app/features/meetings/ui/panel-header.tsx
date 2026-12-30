import { CopyIcon, DownloadIcon } from "lucide-react";
import { toast } from "sonner";

import { copyText } from "@/shared/lib/copy-text";
import { download } from "@/shared/lib/download";
import { TooltipButton } from "@/shared/ui/tooltip-button";

import type { ReactNode } from "react";

/** Long enough to read the hint about AI apps and click. */
const AI_HINT_MS = 8000;

/** The top of a card with a text people may want to take elsewhere. */
export function PanelHeader({
  id,
  title,
  fileName,
  toText,
  action,
  onConnectAi,
}: {
  id?: string;
  title: "Zápis" | "Přepis";
  fileName: string;
  toText: () => string;
  /** What else can be done with the text. */
  action?: ReactNode;
  /** Leads to how AI apps can read meetings by themselves. Offered after copying. */
  onConnectAi?: (() => void) | undefined;
}) {
  const what = title.toLowerCase();
  async function copy() {
    if (!(await copyText(toText()))) {
      toast.error(`Prohlížeč nedovolil kopírování. ${title} si můžete stáhnout.`);
      return;
    }
    const message = `${title} je zkopírovaný`;
    if (onConnectAi == null) {
      toast.success(message);
      return;
    }
    toast.success(message, {
      description: "Nesete ho do AI? Claude, Codex a další si ho přes MCP přečtou samy.",
      duration: AI_HINT_MS,
      action: { label: "Jak na to", onClick: onConnectAi },
    });
  }
  return (
    <div className="flex items-center gap-1 border-b py-1.5 pr-2 pl-(--card-spacing)">
      <h2 id={id} className="mr-auto text-lg font-semibold">
        {title}
      </h2>
      {action}
      <TooltipButton label={`Zkopírovat ${what}`} onClick={() => void copy()}>
        <CopyIcon />
      </TooltipButton>
      <TooltipButton
        label={`Stáhnout ${what}`}
        onClick={() => download(fileName, { text: toText() })}
      >
        <DownloadIcon />
      </TooltipButton>
    </div>
  );
}
