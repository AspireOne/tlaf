import { ClockIcon, MailIcon, UserPlusIcon, UserXIcon } from "lucide-react";
import { toast } from "sonner";

import { readField } from "@/features/accounts/lib/read-field";
import { $api } from "@/shared/api/client";
import { Avatar, AvatarFallback } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { LoadError } from "@/shared/ui/load-error";
import { SettingsSection } from "@/shared/ui/settings-section";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/tooltip";
import { UserAvatar } from "@/shared/ui/user-avatar";

import { FormField } from "./form-field";
import { PersonMenu } from "./person-menu";

import type { ReactNode } from "react";

/** Who may sign in: the accounts, and added people who have not come yet. For administrators. */
export function PeopleCard({ ownId }: { ownId: number }) {
  const { data: users, error: usersError } = $api.useQuery("get", "/api/users");
  const { data: access, error: accessError } = $api.useQuery("get", "/api/access");
  const error = usersError ?? accessError;
  const disallow = $api.useMutation("delete", "/api/access/emails/{email}");
  return (
    <SettingsSection
      title="Lidé"
      description={`${access == null ? "" : describeAccess(access.domain)} Každý vidí jen své schůzky a ty, které s ním někdo sdílí.`}
    >
      <AddPerson />
      {error != null && <LoadError error={error} />}
      {users != null && access != null && (
        <ul className="mt-6 divide-y border-t">
          {users.map((user) => (
            <Person
              key={user.id}
              avatar={
                <UserAvatar user={user} size="lg" tone={user.isActive ? "default" : "muted"} />
              }
              name={user.id === ownId ? `${user.name} (vy)` : user.name}
              detail={user.email}
              badges={
                <>
                  {!user.isActive && <Badge variant="outline">deaktivovaný</Badge>}
                  {user.isAdmin && <Badge variant="secondary">správce</Badge>}
                </>
              }
            >
              {user.id !== ownId && <PersonMenu person={user} />}
            </Person>
          ))}
          {access.waiting.map((email) => (
            <Person
              key={email}
              avatar={
                <Avatar size="lg">
                  <AvatarFallback>
                    <MailIcon className="size-4" />
                  </AvatarFallback>
                </Avatar>
              }
              name={email}
              detail={
                <Badge variant="warning">
                  <ClockIcon />
                  Má přístup, čeká na první přihlášení
                </Badge>
              }
            >
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost-destructive"
                      size="icon-lg"
                      aria-label={`Odebrat přístup: ${email}`}
                      disabled={disallow.isPending}
                      onClick={() => disallow.mutate({ params: { path: { email } } })}
                    />
                  }
                >
                  <UserXIcon />
                </TooltipTrigger>
                <TooltipContent>Odebrat přístup</TooltipContent>
              </Tooltip>
            </Person>
          ))}
        </ul>
      )}
    </SettingsSection>
  );
}

const describeAccess = (domain: string | null) =>
  domain == null
    ? "Přihlásit se můžou jen lidé z tohoto seznamu."
    : `Přihlásit se můžou lidé z tohoto seznamu a každý z ${domain}.`;

function Person({
  avatar,
  name,
  detail,
  badges,
  children,
}: {
  avatar: ReactNode;
  name: string;
  detail: ReactNode;
  badges?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="flex items-center gap-3.5 py-3 last:pb-0">
      {avatar}
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{name}</p>
        <div className="mt-0.5 truncate text-sm text-muted-foreground">{detail}</div>
      </div>
      {badges}
      {children}
    </li>
  );
}

function AddPerson() {
  const allow = $api.useMutation("post", "/api/access/emails");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const email = readField(new FormData(form), "email");
        allow.mutate(
          { body: { email } },
          {
            onSuccess: () => {
              form.reset();
              toast.success("Přidáno. Teď se může přihlásit.");
            },
          },
        );
      }}
    >
      <FormField
        label="E-mail účtu Google"
        name="email"
        type="email"
        autoComplete="off"
        placeholder="jmeno@gmail.com"
        // Adding ends by emptying the field.
        readOnly={allow.isPending}
        action={
          <Button type="submit" disabled={allow.isPending}>
            <UserPlusIcon />
            Přidat
          </Button>
        }
      />
    </form>
  );
}
