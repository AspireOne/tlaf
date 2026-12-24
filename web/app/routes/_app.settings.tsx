import { createFileRoute } from "@tanstack/react-router";

import { AccountCard } from "@/features/accounts/ui/account-card";
import { NotePreferencesCard } from "@/features/accounts/ui/note-preferences-card";
import { PeopleCard } from "@/features/accounts/ui/people-card";
import { ServerCard } from "@/features/administration/ui/server-card";
import { $api } from "@/shared/api/client";
import { SettingsSection } from "@/shared/ui/settings-section";
import { ExtensionSection } from "@/shell/extension-section";
import { ThemeSwitch } from "@/shell/theme-switch";

export const Route = createFileRoute("/_app/settings")({ component: SettingsRoute });

function SettingsRoute() {
  const { data: user } = $api.useQuery("get", "/api/me");
  if (user == null) return null;
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-8 sm:px-6">
      <title>Nastavení · Tl;Af</title>
      <h1 className="mb-1 text-3xl font-semibold">Nastavení</h1>
      <NotePreferencesCard />
      <ExtensionSection />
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
