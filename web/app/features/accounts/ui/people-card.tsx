import { settings } from "@tlaf/settings";
import { EllipsisIcon, KeyRoundIcon, UserMinusIcon, UserPlusIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { $api } from "@/shared/api/client";
import { copyText } from "@/shared/lib/copy-text";
import { initials } from "@/shared/lib/initials";
import { Avatar, AvatarFallback } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import { Input } from "@/shared/ui/input";
import { SettingsSection } from "@/shared/ui/settings-section";

import type { components } from "@generated/api/schema";

type User = components["schemas"]["User"];

/** The accounts, and inviting more. For administrators. */
export function PeopleCard({ ownId }: { ownId: number }) {
  const { data: users } = $api.useQuery("get", "/api/users");
  const [removing, setRemoving] = useState<User | null>(null);
  const [resetting, setResetting] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState<{ user: User; password: string } | null>(null);
  const remove = $api.useMutation("delete", "/api/users/{userId}");
  const reset = $api.useMutation("post", "/api/users/{userId}/password");
  const invite = $api.useMutation("post", "/api/invitations", {
    onSuccess: async ({ url }) => {
      // The link is on the page either way.
      if (await copyText(url)) toast.success("Odkaz s pozvánkou je zkopírovaný");
    },
  });
  return (
    <SettingsSection
      title="Lidé"
      description="Každý vidí jen své schůzky a ty, na které dostane odkaz."
    >
      {users != null && (
        <ul className="divide-y rounded-lg border">
          {users.map((user) => (
            <li key={user.id} className="flex min-h-14 items-center gap-3 py-2 pr-2 pl-4">
              <Avatar size="sm">
                <AvatarFallback>{initials(user.name)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{user.name}</p>
                <p className="truncate text-sm text-muted-foreground">{user.email}</p>
              </div>
              {user.isAdmin && <Badge variant="secondary">správce</Badge>}
              {user.id !== ownId && (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Možnosti: ${user.name}`}
                      />
                    }
                  >
                    <EllipsisIcon />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    <DropdownMenuItem onClick={() => setResetting(user)}>
                      <KeyRoundIcon />
                      Vytvořit nové heslo
                    </DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" onClick={() => setRemoving(user)}>
                      <UserMinusIcon />
                      Smazat účet
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </li>
          ))}
        </ul>
      )}
      {newPassword != null && (
        <CopyField
          label={`Nové heslo: ${newPassword.user.name}`}
          value={newPassword.password}
          hint="Předejte ho hned, znovu se nezobrazí. Kolega si ho může změnit v nastavení."
        />
      )}
      <Button
        variant="outline"
        className="mt-4"
        disabled={invite.isPending}
        onClick={() => invite.mutate({})}
      >
        <UserPlusIcon />
        Pozvat kolegu
      </Button>
      {invite.data != null && (
        <CopyField
          label="Odkaz s pozvánkou"
          value={invite.data.url}
          hint={`Pošlete ho kolegovi. Jde použít jednou a platí ${settings.accounts.invitationDays} dní.`}
        />
      )}
      <ConfirmDialog
        target={resetting}
        onClose={() => setResetting(null)}
        title={({ name }) => `Vytvořit nové heslo? ${name}`}
        description="Současné heslo přestane platit a kolega se všude odhlásí."
        confirmLabel="Vytvořit heslo"
        onConfirm={async (user) => {
          const { password } = await reset.mutateAsync({ params: { path: { userId: user.id } } });
          setNewPassword({ user, password });
        }}
      />
      <ConfirmDialog
        target={removing}
        onClose={() => setRemoving(null)}
        title={({ name }) => `Smazat účet? ${name}`}
        description="Smažou se i všechny jeho schůzky, nahrávky a sdílené odkazy. Nejde to vrátit."
        confirmLabel="Smazat účet"
        onConfirm={({ id: userId }) => remove.mutateAsync({ params: { path: { userId } } })}
      />
    </SettingsSection>
  );
}

function CopyField({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="mt-4 w-full animate-in fade-in">
      <Input readOnly aria-label={label} value={value} onFocus={(event) => event.target.select()} />
      <p className="mt-1.5 text-sm text-muted-foreground">{hint}</p>
    </div>
  );
}
