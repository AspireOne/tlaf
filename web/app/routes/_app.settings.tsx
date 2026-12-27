import { createFileRoute } from "@tanstack/react-router";

import { AccountCard } from "@/features/accounts/ui/account-card";
import { NotePreferencesCard } from "@/features/accounts/ui/note-preferences-card";
import { PeopleCard } from "@/features/accounts/ui/people-card";
import { ServerCard } from "@/features/administration/ui/server-card";
import { $api } from "@/shared/api/client";
import { Page, PageHeader } from "@/shared/ui/page";
import { SettingsSection } from "@/shared/ui/settings-section";
import { ExtensionSection } from "@/shell/extension-section";
import { ThemeSwitch } from "@/shell/theme-switch";

export const Route = createFileRoute("/_app/settings")({ component: SettingsRoute });

function SettingsRoute() {
  const { data: user } = $api.useQuery("get", "/api/me");
  if (user == null) return null;
  return (
    <Page>
      <title>Nastavení · Tl;Af</title>
      <PageHeader title="Nastavení" />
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
    </Page>
  );
}
