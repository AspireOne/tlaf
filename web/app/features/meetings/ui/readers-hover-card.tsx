import { HoverCard, HoverCardContent } from "@/shared/ui/hover-card";

import { SharePerson } from "./share-person";

import type { components } from "@generated/api/schema";
import type { ReactNode } from "react";

export const READERS_DELAY_MS = 250;

/**
 * While the button inside is pointed at, shows everybody the owner has added. The button is a
 * `HoverCardTrigger` with this delay.
 */
export function ReadersHoverCard({
  readers,
  children,
}: {
  readers: components["schemas"]["Share"]["readers"];
  children: ReactNode;
}) {
  return (
    <HoverCard>
      {children}
      {readers.length > 0 && (
        <HoverCardContent align="end" className="w-72 p-3">
          <p className="mb-3 text-muted-foreground">Mají ji mezi svými schůzkami</p>
          <ul className="flex max-h-80 flex-col gap-3 overflow-y-auto">
            {readers.map((person) => (
              <li key={person.id} className="flex items-center gap-3">
                <SharePerson person={person} />
              </li>
            ))}
          </ul>
        </HoverCardContent>
      )}
    </HoverCard>
  );
}
