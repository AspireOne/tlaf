import { createFileRoute, Outlet } from "@tanstack/react-router";

import { $api } from "@/shared/api/client";
import { Page, PageHeader } from "@/shared/ui/page";
import { SettingsNav } from "@/shell/settings-nav";

export const Route = createFileRoute("/_app/settings")({ component: SettingsLayout });

function SettingsLayout() {
  const { data: user } = $api.useQuery("get", "/api/me");
  if (user == null) return null;
  return (
    <Page>
      <title>Nastavení · Tl;Af</title>
      <PageHeader title="Nastavení" />
      <div className="grid gap-x-10 gap-y-4 lg:grid-cols-[13rem_minmax(0,48rem)]">
        <SettingsNav isAdmin={user.isAdmin} />
        <div className="flex min-w-0 flex-col gap-6">
          <Outlet />
        </div>
      </div>
    </Page>
  );
}
