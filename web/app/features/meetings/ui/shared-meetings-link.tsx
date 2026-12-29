import { Link } from "@tanstack/react-router";

import { sharedWith } from "@/features/meetings/lib/shared-with";
import { $api } from "@/shared/api/client";
import { textLink } from "@/shared/ui/text-link";

const PLURAL = new Intl.PluralRules("cs-CZ");

/** How many meetings the signed-in person and somebody else share with each other, if any. */
export function SharedMeetingsLink({ personId }: { personId: number }) {
  const { data: meetings = [] } = $api.useQuery("get", "/api/meetings");
  const count = meetings.filter((meeting) => sharedWith(meeting, personId) != null).length;
  if (count === 0) return null;
  return (
    <Link to="/meetings" search={{ person: personId }} className={textLink}>
      {describeCount(count)}
    </Link>
  );
}

function describeCount(count: number): string {
  const form = PLURAL.select(count);
  if (form === "one") return `${count} společná schůzka`;
  return form === "few" ? `${count} společné schůzky` : `${count} společných schůzek`;
}
