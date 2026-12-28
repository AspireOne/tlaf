import { Link } from "@tanstack/react-router";
import { settings } from "@tlaf/settings";
import { cn } from "cn";
import { PuzzleIcon } from "lucide-react";

import { buttonVariants } from "@/shared/ui/button";
import { Notice } from "@/shared/ui/notice";

import { ConnectButton } from "./connect-button";
import { useExtension, type Extension } from "./use-extension";

const ACTIONS = { missing: "Nainstalovat", unknown: "Jak na to", connected: "Aktualizovat" };

/** Reminds people to install, connect or update the extension. Not on phones, which cannot run it. */
export function ExtensionNotice() {
  const extension = useExtension();
  if (extension == null) return null;
  if (extension.state === "connected" && !extension.isOutdated) return null;
  const { title, text } = describe(extension);
  return (
    <Notice
      variant="brand"
      className="max-md:hidden"
      icon={<PuzzleIcon />}
      title={title}
      action={
        extension.state === "disconnected" ? (
          <ConnectButton variant="inverse" />
        ) : (
          <Link to="/settings/extension" className={cn(buttonVariants({ variant: "inverse" }))}>
            {ACTIONS[extension.state]}
          </Link>
        )
      }
    >
      {text}
    </Notice>
  );
}

function describe(extension: Extension): { title: string; text: string } {
  switch (extension.state) {
    case "missing":
      return {
        title: "Nainstalujte si rozšíření",
        text: "Hovory nahrává rozšíření a v tomto prohlížeči zatím není.",
      };
    case "unknown":
      return {
        title: "Připojte rozšíření",
        text: "Hovory nahrává rozšíření a v tomto prohlížeči zatím není připojené k tomuto serveru.",
      };
    case "disconnected":
      return {
        title: "Připojte rozšíření",
        text: "V tomto prohlížeči ho máte, ale zatím nenahrává na tento server.",
      };
    case "connected":
      return {
        title: "Rozšíření je příliš staré",
        text: `Tento server potřebuje aspoň verzi ${settings.extension.minimumVersion}, vy máte ${extension.version}.`,
      };
  }
}
