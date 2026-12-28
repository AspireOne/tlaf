import { createFileRoute } from "@tanstack/react-router";

import { AccountCard } from "@/features/accounts/ui/account-card";
import { $api } from "@/shared/api/client";
import { SettingsSection } from "@/shared/ui/settings-section";
import { ThemeSwitch } from "@/shell/theme-switch";

export const Route = createFileRoute("/_app/settings/account")({ component: AccountRoute });

function AccountRoute() {
  const { data: user } = $api.useQuery("get", "/api/me");
  if (user == null) return null;
  return (
    <>
      <AccountCard user={user} />
      <SettingsSection
        title="Vzhled"
        description="Platí jen pro tento prohlížeč."
        action={<ThemeSwitch withLabels />}
      />
    </>
  );
}
