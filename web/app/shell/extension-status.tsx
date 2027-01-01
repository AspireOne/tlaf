import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { PuzzleIcon } from "lucide-react";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";

import { useExtension, type Extension } from "./use-extension";

const TEXTS: Record<Extension["state"], { label: string; tooltip: string }> = {
  connected: {
    label: "Připraveno nahrávat",
    tooltip: "Rozšíření je připojené k tomuto serveru.",
  },
  disconnected: {
    label: "Rozšíření nepřipojeno",
    tooltip: "Rozšíření tu máte, ale nenahrává na tento server.",
  },
  missing: {
    label: "Chybí rozšíření",
    tooltip: "Bez rozšíření se v tomto prohlížeči hovory nenahrají.",
  },
  unknown: {
    label: "Rozšíření nepřipojeno",
    tooltip: "Rozšíření není připojené k tomuto serveru.",
  },
};

/** Whether the next call can be recorded in this browser, on every page. */
export function ExtensionStatus() {
  const extension = useExtension();
  if (extension == null) return null;
  const { label, tooltip } = TEXTS[extension.state];
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            to="/settings/extension"
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 max-lg:hidden"
          />
        }
      >
        <PuzzleIcon
          aria-hidden
          className={cn(
            "size-4",
            extension.state === "connected" ? "text-success" : "text-destructive",
          )}
        />
        {label}
      </TooltipTrigger>
      <TooltipContent>{tooltip}</TooltipContent>
    </Tooltip>
  );
}
