import { UsersIcon } from "lucide-react";

/** Stands where the sharing of one's own meetings does. */
export function SharedBy({ ownerName }: { ownerName: string }) {
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted-foreground [&_svg]:size-3.5 [&_svg]:shrink-0">
      <UsersIcon aria-hidden />
      Sdílí {ownerName}
    </span>
  );
}
