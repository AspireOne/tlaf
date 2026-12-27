import { formatDay } from "@/shared/lib/format";

import { MeetingRow } from "./meeting-row";

import type { components } from "@generated/api/schema";

/** Meetings under the days they were held on, in the order given. */
export function MeetingDays({
  meetings,
}: {
  meetings: readonly components["schemas"]["MeetingListItem"][];
}) {
  return [...Map.groupBy(meetings, ({ startedAt }) => formatDay(startedAt))].map(([day, group]) => (
    <section key={day}>
      <h3 className="mb-2.5 text-sm font-medium text-muted-foreground first-letter:uppercase">
        {day}
      </h3>
      <ul className="flex flex-col gap-3">
        {group.map((meeting) => (
          <MeetingRow key={meeting.id} meeting={meeting} />
        ))}
      </ul>
    </section>
  ));
}
