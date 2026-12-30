import { ClockIcon, MailIcon, UserXIcon } from "lucide-react";

import { $api } from "@/shared/api/client";
import { formatDate } from "@/shared/lib/format";
import { Avatar, AvatarFallback } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { Card, CardContent } from "@/shared/ui/card";
import { LoadError } from "@/shared/ui/load-error";
import { Page, PageHeader } from "@/shared/ui/page";
import { Skeleton } from "@/shared/ui/skeleton";
import { TooltipButton } from "@/shared/ui/tooltip-button";
import { UserAvatar } from "@/shared/ui/user-avatar";

import { AddPersonDialog } from "./add-person-dialog";
import { PersonMenu } from "./person-menu";

import type { components } from "@generated/api/schema";
import type { ReactNode } from "react";

/** Everybody with an account. Administrators also decide here who may sign in. */
export function PeoplePage({
  user: { id: ownId, isAdmin },
  renderSharedMeetings,
}: {
  user: components["schemas"]["User"];
  /** What the signed-in person has in common with somebody else. */
  renderSharedMeetings: (personId: number) => ReactNode;
}) {
  const { data: people, error } = $api.useQuery("get", "/api/users");
  return (
    <Page>
      <title>Lidé · Tl;Af</title>
      <PageHeader
        title="Lidé"
        description="Každý vidí jen své schůzky a ty, které s ním někdo sdílí."
      >
        {isAdmin && <AddPersonDialog />}
      </PageHeader>
      {error != null && <LoadError error={error} />}
      {people == null && error == null && <PeopleSkeleton />}
      {people != null && (
        <Card className="text-base">
          <CardContent>
            <ul aria-label="Lidé" className="divide-y">
              {people.map((person) => (
                <Row
                  key={person.id}
                  avatar={
                    <UserAvatar
                      user={person}
                      size="lg"
                      tone={person.isActive ? "default" : "muted"}
                    />
                  }
                  name={person.id === ownId ? `${person.name} (vy)` : person.name}
                  badges={
                    <>
                      {!person.isActive && <Badge variant="outline">deaktivovaný</Badge>}
                      {person.isAdmin && <Badge variant="secondary">správce</Badge>}
                    </>
                  }
                  detail={
                    <>
                      <span className="truncate">{person.email}</span>
                      <span>V Tl;Af od {formatDate(person.createdAt)}</span>
                      {person.id !== ownId && renderSharedMeetings(person.id)}
                    </>
                  }
                >
                  {isAdmin && person.id !== ownId && <PersonMenu person={person} />}
                </Row>
              ))}
              {isAdmin && <WaitingPeople />}
            </ul>
          </CardContent>
        </Card>
      )}
    </Page>
  );
}

/** Holds the place of the list. Appears only when loading takes a while. */
function PeopleSkeleton() {
  return (
    <Card
      role="status"
      aria-label="Načítám"
      className="animate-in delay-300 fill-mode-backwards fade-in"
    >
      <CardContent className="divide-y">
        {["a", "b", "c", "d"].map((key) => (
          <div key={key} className="flex items-center gap-3.5 py-3 first:pt-0 last:pb-0">
            <Skeleton className="size-10 rounded-full" />
            <div className="flex-1">
              <Skeleton className="h-5 w-1/3" />
              <Skeleton className="mt-2.5 h-4 w-2/3" />
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

/** Added people who have not come yet. */
function WaitingPeople() {
  const { data: access, error } = $api.useQuery("get", "/api/access");
  const disallow = $api.useMutation("delete", "/api/access/emails/{email}");
  if (access == null) {
    return (
      error != null && (
        <li>
          <LoadError error={error} />
        </li>
      )
    );
  }
  return access.waiting.map((email) => (
    <Row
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
        <Badge variant="warning" className="max-w-full">
          <ClockIcon />
          Čeká na první přihlášení
        </Badge>
      }
    >
      <TooltipButton
        label={`Odebrat přístup: ${email}`}
        tooltip="Odebrat přístup"
        variant="ghost-destructive"
        size="icon-lg"
        disabled={disallow.isPending}
        onClick={() => disallow.mutate({ params: { path: { email } } })}
      >
        <UserXIcon />
      </TooltipButton>
    </Row>
  ));
}

function Row({
  avatar,
  name,
  badges,
  detail,
  children,
}: {
  avatar: ReactNode;
  name: string;
  badges?: ReactNode;
  detail: ReactNode;
  /** What an administrator can do with them. */
  children: ReactNode;
}) {
  return (
    <li className="flex items-center gap-3.5 py-3 first:pt-0 last:pb-0">
      {avatar}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate font-medium">{name}</p>
          {badges}
        </div>
        <div className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-muted-foreground">
          {detail}
        </div>
      </div>
      {children}
    </li>
  );
}
