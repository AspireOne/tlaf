import { UserAvatar } from "@/shared/ui/user-avatar";

/** Somebody with an account, as a row shows them. Stands in a flex container. */
export function SharePerson({
  person,
}: {
  person: { name: string; email: string; pictureUrl: string | null };
}) {
  return (
    <>
      <UserAvatar user={person} size="lg" />
      <span className="min-w-0 flex-1 leading-snug">
        <span className="block truncate font-medium">{person.name}</span>
        <span className="block truncate text-muted-foreground">{person.email}</span>
      </span>
    </>
  );
}
