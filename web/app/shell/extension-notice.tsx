import { Link } from "@tanstack/react-router";
import { settings } from "@tlaf/settings";
import { cn } from "cn";
import { PuzzleIcon } from "lucide-react";

import { buttonVariants } from "@/shared/ui/button";

import { useExtensionVersion } from "./use-extension-version";

/** Reminds people to install or update the extension. Not on phones, which cannot run it. */
export function ExtensionNotice() {
  const version = useExtensionVersion();
  if (version === settings.extension.version) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-dashed px-5 py-4 max-md:hidden">
      <PuzzleIcon aria-hidden className="size-5 text-muted-foreground" />
      <p className="min-w-0 flex-1">
        {version == null
          ? "V tomto prohlížeči není rozšíření, které hovory nahrává."
          : `Je tu nová verze rozšíření (${settings.extension.version}). Vy máte ${version}.`}
      </p>
      <Link to="/settings" hash="extension" className={cn(buttonVariants({ variant: "outline" }))}>
        {version == null ? "Nainstalovat" : "Aktualizovat"}
      </Link>
    </div>
  );
}
