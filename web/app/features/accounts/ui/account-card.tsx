import { SettingsSection } from "@/shared/ui/settings-section";
import { UserAvatar } from "@/shared/ui/user-avatar";

import { GoogleLogo } from "./google-logo";

import type { components } from "@generated/api/schema";

/** Who one is signed in as. */
export function AccountCard({ user }: { user: components["schemas"]["User"] }) {
  const { name, email } = user;
  return (
    <SettingsSection
      title="Účet"
      description="Takhle vás uvidí ostatní. Jméno a fotka jsou z vašeho účtu Google a obnoví se při každém přihlášení."
      action={
        <div className="flex min-w-0 items-center gap-4">
          <UserAvatar user={user} tone="own" size="xl" />
          <div className="min-w-0">
            <p className="truncate font-medium">{name}</p>
            <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground [&>svg]:size-4 [&>svg]:shrink-0">
              <GoogleLogo />
              <span className="sr-only">Přihlášeno účtem Google</span>
              <span className="truncate">{email}</span>
            </p>
          </div>
        </div>
      }
    />
  );
}
