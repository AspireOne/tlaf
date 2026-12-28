import { settings } from "@tlaf/settings";
import { cn } from "cn";

import { buttonVariants } from "@/shared/ui/button";
import { SettingsSection } from "@/shared/ui/settings-section";

import { ConnectButton } from "./connect-button";
import { InstallGuide } from "./install-guide";
import { CONNECT_URL, DOWNLOAD_URL, useExtension, type Extension } from "./use-extension";

/** Everything about the extension: how to get, connect and update it. */
export function ExtensionSection() {
  const extension = useExtension();
  const isMissing = extension?.state === "missing";
  const isOutdated = extension != null && !isMissing && extension.isOutdated;
  const needsGuide = isMissing || isOutdated;
  return (
    <SettingsSection
      title="Rozšíření do prohlížeče"
      description={extension == null ? "Zjišťuji, jestli ho máte…" : describe(extension)}
      action={
        <>
          {extension?.state === "disconnected" && <ConnectButton />}
          {extension?.state === "connected" && (
            <a href={CONNECT_URL} className={cn(buttonVariants({ variant: "outline" }))}>
              Spravovat připojení
            </a>
          )}
        </>
      }
    >
      <div className="flex flex-col items-start gap-4">
        {needsGuide && <InstallGuide isUpdate={isOutdated} />}
        {extension != null && !needsGuide && (
          <a
            href={DOWNLOAD_URL}
            download
            className="text-sm font-medium text-link underline-offset-4 hover:underline"
          >
            Stáhnout pro jiný prohlížeč
          </a>
        )}
      </div>
    </SettingsSection>
  );
}

function describe(extension: Extension): string {
  if (extension.state === "missing") {
    return "Nahrává hovory v Google Meet v Chromu, Brave a dalších prohlížečích postavených na Chromiu. V tomhle prohlížeči ho zatím nemáte.";
  }
  const { state, version, isOutdated } = extension;
  const age = isOutdated
    ? `Máte verzi ${version}. Nová je ${settings.extension.version}.`
    : `Máte verzi ${version}.`;
  return state === "connected"
    ? `${age} Nahrává na tento server.`
    : `${age} Zatím nenahrává na tento server. Připojte ho.`;
}
