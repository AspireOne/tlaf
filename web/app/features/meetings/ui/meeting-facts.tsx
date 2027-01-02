import { ClockIcon, ListTodoIcon, UsersIcon } from "lucide-react";

import { formatDuration } from "@/shared/lib/format";

import type { components } from "@generated/api/schema";

const MAX_NAMES = 5;

/** Who was in a meeting, how long it took and what is left to do. */
export function MeetingFacts({
  meeting: { people, status, durationMs, openActionItems },
}: {
  meeting: components["schemas"]["MeetingListItem"];
}) {
  return (
    <span className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground empty:hidden [&_svg]:size-4 [&_svg]:shrink-0">
      {status === "ready" && (
        <span className="flex items-center gap-1.5">
          <ClockIcon aria-hidden />
          {formatDuration(durationMs)}
        </span>
      )}
      {openActionItems > 0 && (
        <span className="flex items-center gap-1.5">
          <ListTodoIcon aria-hidden />
          {formatActionItemCount(openActionItems)}
        </span>
      )}
      {people.length > 0 && (
        <span className="flex min-w-0 items-start gap-1.5">
          <UsersIcon aria-label="Účastníci" className="mt-0.5" />
          <People names={people} />
        </span>
      )}
    </span>
  );
}

/** "Anna, Boris", or the first few "a další 4". */
function People({ names }: { names: readonly string[] }) {
  // Leaving out a single name would save nothing.
  if (names.length <= MAX_NAMES + 1) return names.join(", ");
  const others = names.slice(MAX_NAMES);
  return (
    <span>
      {names.slice(0, MAX_NAMES).join(", ")}{" "}
      {/* Above the link that fills the card, or the names would not show on hover. */}
      <span className="relative z-1" title={others.join(", ")}>
        a další {others.length}
      </span>
    </span>
  );
}

const PLURAL = new Intl.PluralRules("cs");
const ACTION_ITEMS: Partial<Record<Intl.LDMLPluralRule, string>> = {
  one: "akční bod",
  few: "akční body",
};

const formatActionItemCount = (count: number) =>
  `${count} ${ACTION_ITEMS[PLURAL.select(count)] ?? "akčních bodů"}`;
