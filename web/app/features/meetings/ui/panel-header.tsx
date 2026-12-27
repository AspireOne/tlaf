import { CopyIcon, DownloadIcon } from "lucide-react";
import { toast } from "sonner";

import { copyText } from "@/shared/lib/copy-text";
import { download } from "@/shared/lib/download";
import { Button } from "@/shared/ui/button";

/** The top of a card with a text people may want to take elsewhere. */
export function PanelHeader({
  id,
  title,
  fileName,
  toText,
}: {
  id?: string;
  title: "Zápis" | "Přepis";
  fileName: string;
  toText: () => string;
}) {
  const what = title.toLowerCase();
  async function copy() {
    if (await copyText(toText())) toast.success(`${title} je zkopírovaný`);
    else toast.error(`Prohlížeč nedovolil kopírování. ${title} si můžete stáhnout.`);
  }
  return (
    <div className="flex items-center gap-1 border-b py-2.5 pr-3 pl-(--card-spacing)">
      <h2 id={id} className="mr-auto text-lg font-semibold">
        {title}
      </h2>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Zkopírovat ${what}`}
        onClick={() => void copy()}
      >
        <CopyIcon />
        Zkopírovat
      </Button>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Stáhnout ${what}`}
        onClick={() => download(fileName, { text: toText() })}
      >
        <DownloadIcon />
        Stáhnout
      </Button>
    </div>
  );
}
