import { Link } from "@tanstack/react-router";

import { meetingName } from "@/features/meetings/lib/meeting-name";
import { UserAvatar } from "@/shared/ui/user-avatar";

import { CalendarLeaf, MeetingTimes } from "./meeting-date";
import { ShareStatus } from "./share-status";

import type { components } from "@generated/api/schema";
import type { ReactNode } from "react";

type Meeting = components["schemas"]["MeetingListItem"];
type Person = { id: string | number; name: string; pictureUrl: string | null };

const MAX_PEOPLE = 6;

/** The meeting that a group of tasks comes from: when it was, who was there and who can see it. */
export function TaskMeeting({ meeting }: { meeting: Meeting }) {
  const { id, title, startedAt, people, share } = meeting;
  return (
    <div className="flex min-w-0 flex-col gap-5 lg:py-2">
      <div className="flex items-start gap-4">
        <CalendarLeaf instant={startedAt} />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg leading-snug font-semibold text-balance wrap-anywhere">
            <Link
              to="/meetings/$meetingId"
              params={{ meetingId: id }}
              className="rounded-sm underline decoration-1 underline-offset-4 outline-none hover:text-link focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {meetingName(title)}
            </Link>
          </h2>
          {/* The calendar leaf shows the day already, but not to screen readers. */}
          <MeetingTimes meeting={meeting} className="relative gap-x-4 *:first:sr-only" />
        </div>
      </div>
      <div className="grid gap-x-10 gap-y-4 border-t pt-4 sm:grid-cols-2 lg:grid-cols-1">
        {people.length > 0 && (
          <Fact label="Účastníci" value={<span className="tabular-nums">{people.length}</span>}>
            <People people={people.map((name) => ({ id: name, name, pictureUrl: null }))} />
          </Fact>
        )}
        <Fact label="Sdílení" value={<ShareStatus meeting={meeting} />}>
          {share != null && share.readers.length > 0 && <People people={share.readers} />}
        </Fact>
      </div>
    </div>
  );
}

function Fact({
  label,
  value,
  children,
}: {
  label: string;
  value: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section aria-label={label} className="flex min-w-0 flex-col gap-2.5">
      <div className="flex min-h-6 items-center justify-between gap-3 text-muted-foreground">
        <h3 className="font-medium">{label}</h3>
        {value}
      </div>
      {children}
    </section>
  );
}

function People({ people }: { people: readonly Person[] }) {
  // Leaving out a single name would save nothing.
  const shown = people.length > MAX_PEOPLE + 1 ? people.slice(0, MAX_PEOPLE) : people;
  const others = people.slice(shown.length);
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {shown.map((person) => (
        <li key={person.id} className="flex max-w-full items-center gap-2">
          <UserAvatar user={person} size="sm" />
          <span className="truncate">{person.name}</span>
        </li>
      ))}
      {others.length > 0 && (
        <li className="text-muted-foreground" title={others.map(({ name }) => name).join(", ")}>
          a další {others.length}
        </li>
      )}
    </ul>
  );
}
