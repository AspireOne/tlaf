import { useState } from "react";
import { toast } from "sonner";

import { $api } from "@/shared/api/client";
import { Button } from "@/shared/ui/button";
import { SettingsSection } from "@/shared/ui/settings-section";
import { UserAvatar } from "@/shared/ui/user-avatar";

import { FormField } from "./form-field";
import { GoogleLogo } from "./google-logo";

import type { components } from "@generated/api/schema";

/** One's own name. */
export function AccountCard({ user }: { user: components["schemas"]["User"] }) {
  const { name, email } = user;
  const [draft, setDraft] = useState(name);
  const rename = $api.useMutation("put", "/api/me/name", {
    onSuccess: () => toast.success("Uloženo"),
  });
  return (
    <SettingsSection
      title="Účet"
      description="Takhle vás uvidí ostatní."
      action={
        <div className="flex h-9 min-w-0 items-center gap-2.5 rounded-lg border px-3 text-sm [&>svg]:size-4 [&>svg]:shrink-0">
          <GoogleLogo />
          <span className="sr-only">Přihlášeno účtem Google</span>
          <span className="truncate">{email}</span>
        </div>
      }
    >
      <form
        className="flex items-start gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          rename.mutate({ body: { name: draft } });
        }}
      >
        <UserAvatar user={user} tone="own" size="xl" className="max-sm:hidden" />
        <div className="min-w-0 flex-1">
          <FormField
            label="Jméno a příjmení"
            hint="Mějte ho stejné jako v Google Meet. Podle něj se poznají vaše úkoly."
            autoComplete="name"
            maxLength={100}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            action={
              <Button type="submit" disabled={draft.trim() === name || rename.isPending}>
                Uložit
              </Button>
            }
          />
        </div>
      </form>
    </SettingsSection>
  );
}
