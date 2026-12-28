import { EllipsisIcon, MailIcon, UserMinusIcon, UserPlusIcon, XIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { readField } from "@/features/accounts/lib/read-field";
import { $api } from "@/shared/api/client";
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
import { SettingsSection } from "@/shared/ui/settings-section";

import { FormField } from "./form-field";

import type { components } from "@generated/api/schema";

type User = components["schemas"]["User"];

/** Who may sign in: the accounts, and added people who have not come yet. For administrators. */
export function PeopleCard({ ownId }: { ownId: number }) {
  const { data: users } = $api.useQuery("get", "/api/users");
  const { data: access } = $api.useQuery("get", "/api/access");
  const [removing, setRemoving] = useState<User | null>(null);
  const remove = $api.useMutation("delete", "/api/users/{userId}");
  const disallow = $api.useMutation("delete", "/api/access/emails/{email}");
  return (
    <SettingsSection
      title="Lidé"
      description={`${
        access?.domain == null
          ? "Přihlásit se můžou jen lidé z tohoto seznamu."
          : `Přihlásit se můžou lidé z tohoto seznamu a každý z ${access.domain}.`
      } Každý vidí jen své schůzky a ty, na které dostane odkaz.`}
    >
      {users != null && access != null && (
        <ul className="divide-y rounded-lg border">
          {users.map((user) => (
            <Person
              key={user.id}
              picture={initials(user.name)}
              name={user.name}
              detail={user.email}
              badge={user.isAdmin && <Badge variant="secondary">správce</Badge>}
            >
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
                    <DropdownMenuItem variant="destructive" onClick={() => setRemoving(user)}>
                      <UserMinusIcon />
                      Smazat účet
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </Person>
          ))}
          {access.waiting.map((email) => (
            <Person
              key={email}
              picture={<MailIcon className="size-3.5" />}
              name={email}
              detail="Čeká na první přihlášení"
            >
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Odebrat ${email}`}
                disabled={disallow.isPending}
                onClick={() => disallow.mutate({ params: { path: { email } } })}
              >
                <XIcon />
              </Button>
            </Person>
          ))}
        </ul>
      )}
      <AddPerson />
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

function Person({
  picture,
  name,
  detail,
  badge,
  children,
}: {
  picture: ReactNode;
  name: string;
  detail: string;
  badge?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="flex min-h-14 items-center gap-3 py-2 pr-2 pl-4">
      <Avatar size="sm">
        <AvatarFallback>{picture}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{name}</p>
        <p className="truncate text-sm text-muted-foreground">{detail}</p>
      </div>
      {badge}
      {children}
    </li>
  );
}

function AddPerson() {
  const allow = $api.useMutation("post", "/api/access/emails");
  return (
    <form
      className="mt-4 flex flex-wrap items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const email = readField(new FormData(form), "email");
        allow.mutate(
          { body: { email } },
          {
            onSuccess: () => {
              form.reset();
              toast.success(`Přidáno. Pošlete ${email} adresu ${window.location.origin}`);
            },
          },
        );
      }}
    >
      <div className="min-w-0 flex-1 basis-60">
        <FormField label="E-mail účtu Google" name="email" type="email" autoComplete="off" />
      </div>
      <Button type="submit" variant="outline" disabled={allow.isPending}>
        <UserPlusIcon />
        Přidat člověka
      </Button>
    </form>
  );
}
