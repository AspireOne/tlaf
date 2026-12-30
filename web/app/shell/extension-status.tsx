import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { PuzzleIcon } from "lucide-react";

import { useExtension, type Extension } from "./use-extension";

const LABELS: Record<Extension["state"], string> = {
  connected: "Připraveno nahrávat",
  disconnected: "Rozšíření nepřipojeno",
  missing: "Chybí rozšíření",
  unknown: "Rozšíření nepřipojeno",
};

/** Whether the next call can be recorded in this browser, on every page. */
export function ExtensionStatus() {
  const extension = useExtension();
  if (extension == null) return null;
  return (
    <Link
      to="/settings/extension"
      className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 max-lg:hidden"
    >
      <PuzzleIcon
        aria-hidden
        className={cn(
          "size-4",
          extension.state === "connected" ? "text-success" : "text-destructive",
        )}
      />
      {LABELS[extension.state]}
    </Link>
  );
}
