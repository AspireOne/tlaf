import { createFileRoute } from "@tanstack/react-router";
import { settings } from "@tlaf/settings";

import { AccountCard } from "@/features/accounts/ui/account-card";
import { NotePreferencesCard } from "@/features/accounts/ui/note-preferences-card";
import { PeopleCard } from "@/features/accounts/ui/people-card";
import { ServerCard } from "@/features/administration/ui/server-card";
import { $api } from "@/shared/api/client";
import { SettingsSection } from "@/shared/ui/settings-section";
import { InstallGuide } from "@/shell/install-guide";
import { ThemeSwitch } from "@/shell/theme-switch";
import { useExtensionVersion } from "@/shell/use-extension-version";

export const Route = createFileRoute("/_app/settings")({ component: SettingsRoute });

function SettingsRoute() {
  const { data: user } = $api.useQuery("get", "/api/me");
  const extensionVersion = useExtensionVersion();
  if (user == null) return null;
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-8 sm:px-6">
      <title>Nastavení · Tl;Af</title>
      <h1 className="mb-1 text-3xl font-semibold">Nastavení</h1>
      <NotePreferencesCard />
      <SettingsSection
        id="extension"
        title="Rozšíření do prohlížeče"
        description={describeExtension(extensionVersion)}
      >
        <InstallGuide isUpdate={extensionVersion != null} />
      </SettingsSection>
      <SettingsSection title="Vzhled" description="Platí jen pro tento prohlížeč.">
        <ThemeSwitch withLabels />
      </SettingsSection>
      <AccountCard name={user.name} email={user.email} />
      {user.isAdmin && (
        <>
          <PeopleCard ownId={user.id} />
          <ServerCard />
        </>
      )}
    </div>
  );
}

function describeExtension(version: string | null): string {
  if (version == null) {
    return "Nahrává hovory v Google Meet v Chromu, Brave a dalších prohlížečích postavených na Chromiu. V tomhle prohlížeči ho zatím nemáte.";
  }
  return version === settings.extension.version
    ? `Máte nejnovější verzi ${version}.`
    : `Máte verzi ${version}. Nová je ${settings.extension.version}.`;
}
