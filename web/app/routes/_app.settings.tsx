import { createFileRoute } from "@tanstack/react-router";

import { GlossaryCard } from "@/features/accounts/ui/glossary-card";
import { PeopleCard } from "@/features/accounts/ui/people-card";
import { $api } from "@/shared/api/client";
import { SettingsSection } from "@/shared/ui/settings-section";
import { InstallGuide } from "@/shell/install-guide";

export const Route = createFileRoute("/_app/settings")({ component: SettingsRoute });

function SettingsRoute() {
  const { data: user } = $api.useQuery("get", "/api/me");
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-8 sm:px-6">
      <title>Nastavení · Tl;Af</title>
      <h1 className="mb-1 text-3xl font-semibold">Nastavení</h1>
      <GlossaryCard />
      <SettingsSection
        title="Rozšíření do prohlížeče"
        description="Nahrává hovory v Google Meet v Chromu, Brave a dalších prohlížečích postavených na Chromiu."
      >
        <InstallGuide />
      </SettingsSection>
      {user?.isAdmin === true && <PeopleCard />}
    </div>
  );
}
