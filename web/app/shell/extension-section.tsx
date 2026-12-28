import { settings } from "@tlaf/settings";
import { cn } from "cn";

import { buttonVariants } from "@/shared/ui/button";
import { SettingsSection } from "@/shared/ui/settings-section";

import { ConnectButton } from "./connect-button";
import { InstallGuide, ToolbarHint } from "./install-guide";
import {
  CONNECT_URL,
  isFirefox,
  OTHER_DOWNLOAD_URL,
  useExtension,
  type Extension,
} from "./use-extension";

/** Everything about the extension: how to get, connect and update it. */
export function ExtensionSection() {
  const extension = useExtension();
  const isOutdated = extension != null && "isOutdated" in extension && extension.isOutdated;
  const isUnknown = extension?.state === "unknown";
  const needsGuide = extension?.state === "missing" || isUnknown || isOutdated;
  return (
    <SettingsSection
      title="Rozšíření do prohlížeče"
      description={extension == null ? "Zjišťuji, jestli ho máte…" : describe(extension)}
      action={
        <>
          {extension?.state === "disconnected" && <ConnectButton />}
          {extension?.state === "connected" && !isFirefox && (
            <a href={CONNECT_URL} className={cn(buttonVariants({ variant: "outline" }))}>
              Spravovat připojení
            </a>
          )}
        </>
      }
    >
      <div className="flex flex-col items-start gap-4">
        {isUnknown && <ToolbarHint />}
        {needsGuide && (
          <div>
            <InstallGuide isUpdate={isOutdated} />
          </div>
        )}
        {extension != null && !needsGuide && (
          <a
            href={OTHER_DOWNLOAD_URL}
            download
            className="text-sm font-medium text-link underline-offset-4 hover:underline"
          >
            {isFirefox ? "Stáhnout pro Chrome a Brave" : "Stáhnout pro Firefox"}
          </a>
        )}
      </div>
    </SettingsSection>
  );
}

function describe(extension: Extension): string {
  if (extension.state === "missing") {
    return "Nahrává hovory v Google Meet ve Firefoxu, Chromu, Brave a dalších prohlížečích postavených na Chromiu. V tomhle prohlížeči ho zatím nemáte.";
  }
  if (extension.state === "unknown") {
    return "Nahrává hovory v Google Meet. V tomhle prohlížeči zatím není připojené k tomuto serveru. Pokud ho ještě nemáte, nainstalujte ho.";
  }
  const { state, version, isOutdated } = extension;
  const age = isOutdated
    ? `Máte verzi ${version}. Nová je ${settings.extension.version}.`
    : `Máte verzi ${version}.`;
  const change = isFirefox ? " Připojení změníte kliknutím na ikonu Tl;Af v liště." : "";
  return state === "connected"
    ? `${age} Nahrává na tento server.${change}`
    : `${age} Zatím nenahrává na tento server. Připojte ho.`;
}
