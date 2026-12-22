import { settings } from "@tlaf/settings";
import { UserPlusIcon } from "lucide-react";
import { toast } from "sonner";

import { $api } from "@/shared/api/client";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { SettingsSection } from "@/shared/ui/settings-section";

/** The accounts, and inviting more. For administrators. */
export function PeopleCard() {
  const { data: users } = $api.useQuery("get", "/api/users");
  const invite = $api.useMutation("post", "/api/invitations", {
    onSuccess: ({ url }) => {
      // Fails when the browser refuses the clipboard; the link is on the page either way.
      void navigator.clipboard.writeText(url).then(
        () => toast.success("Odkaz s pozvánkou je zkopírovaný"),
        () => undefined,
      );
    },
  });
  return (
    <SettingsSection
      title="Lidé"
      description="Každý vidí jen své schůzky a ty, na které dostane odkaz."
    >
      {users != null && (
        <ul className="divide-y rounded-lg border">
          {users.map(({ id, name, email, isAdmin }) => (
            <li key={id} className="flex flex-wrap items-baseline gap-x-3 px-4 py-2.5">
              <span className="font-medium">{name}</span>
              <span className="text-sm text-muted-foreground">{email}</span>
              {isAdmin && <span className="ml-auto text-sm text-muted-foreground">správce</span>}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex flex-col items-start gap-3">
        <Button variant="outline" disabled={invite.isPending} onClick={() => invite.mutate({})}>
          <UserPlusIcon />
          Pozvat kolegu
        </Button>
        {invite.data != null && (
          <div className="w-full">
            <Input
              readOnly
              aria-label="Odkaz s pozvánkou"
              value={invite.data.url}
              onFocus={(event) => event.target.select()}
            />
            <p className="mt-1.5 text-sm text-muted-foreground">
              Pošlete ho kolegovi. Jde použít jednou a platí {settings.accounts.invitationDays} dní.
            </p>
          </div>
        )}
      </div>
    </SettingsSection>
  );
}
