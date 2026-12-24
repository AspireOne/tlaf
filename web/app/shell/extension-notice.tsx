import { Link } from "@tanstack/react-router";
import { settings } from "@tlaf/settings";
import { cn } from "cn";
import { PuzzleIcon } from "lucide-react";

import { buttonVariants } from "@/shared/ui/button";

import { ConnectButton } from "./connect-button";
import { useExtension } from "./use-extension";

/** Reminds people to install, connect or update the extension. Not on phones, which cannot run it. */
export function ExtensionNotice() {
  const extension = useExtension();
  if (extension == null) return null;
  if (extension.state === "connected" && !extension.isOutdated) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-dashed px-5 py-4 max-md:hidden">
      <PuzzleIcon aria-hidden className="size-5 text-muted-foreground" />
      <p className="min-w-0 flex-1">
        {extension.state === "missing"
          ? "V tomto prohlížeči není rozšíření, které hovory nahrává."
          : extension.state === "disconnected"
            ? "Rozšíření v tomto prohlížeči zatím nenahrává na tento server."
            : `Je tu nová verze rozšíření (${settings.extension.version}). Vy máte ${extension.version}.`}
      </p>
      {extension.state === "disconnected" ? (
        <ConnectButton variant="outline" />
      ) : (
        <Link
          to="/settings"
          hash="extension"
          className={cn(buttonVariants({ variant: "outline" }))}
        >
          {extension.state === "missing" ? "Nainstalovat" : "Aktualizovat"}
        </Link>
      )}
    </div>
  );
}
