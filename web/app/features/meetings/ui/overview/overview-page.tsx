import { isProcessing, refetchMeetingsEvery } from "@/features/meetings/lib/polling";
import { MeetingsSkeleton } from "@/features/meetings/ui/meetings-skeleton";
import { $api } from "@/shared/api/client";
import { formatToday, greeting } from "@/shared/lib/format";
import { LoadError } from "@/shared/ui/load-error";
import { Page, PageHeader } from "@/shared/ui/page";

import { LatestNotes } from "./latest-notes";
import { MeetingTiles } from "./meeting-tiles";
import { OngoingMeetings } from "./ongoing-meetings";

import type { components } from "@generated/api/schema";
import type { ReactNode } from "react";

type Meeting = components["schemas"]["MeetingListItem"];

const MAX_MEETINGS = 5;

/**
 * The first page: what is going on and what the last meetings were about.
 * `notice` stands above it, `firstSteps` replaces it before the first meeting.
 */
export function OverviewPage({
  userName,
  notice,
  firstSteps,
}: {
  userName: string;
  notice: ReactNode;
  firstSteps: ReactNode;
}) {
  const { data: meetings, error } = $api.useQuery("get", "/api/meetings", undefined, {
    refetchInterval: ({ state: { data } }) => refetchMeetingsEvery(data),
  });
  if (meetings == null) {
    return error == null ? <MeetingsSkeleton /> : <LoadError error={error} />;
  }
  if (meetings.length === 0) return firstSteps;
  const ongoing = meetings.filter((meeting) => isProcessing(meeting));
  const finished = meetings.filter((meeting) => !isProcessing(meeting));
  return (
    <Page>
      <PageHeader title={greeting(userName)} description={`Je ${formatToday()}.`} />
      {notice}
      {ongoing.length > 0 && <OngoingMeetings meetings={ongoing} />}
      <RecentMeetings meetings={finished} />
    </Page>
  );
}

function RecentMeetings({ meetings }: { meetings: readonly Meeting[] }) {
  // Its row would only repeat what the card above it says.
  const latest = meetings.find(({ overview }) => overview != null);
  const others = meetings.filter((meeting) => meeting !== latest).slice(0, MAX_MEETINGS);
  const title = latest == null ? "Poslední schůzky" : "Další schůzky";
  return (
    <div className="flex min-w-0 flex-col gap-6 lg:gap-8">
      {latest != null && <LatestNotes meeting={latest} />}
      <section aria-label={title} className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold">{title}</h2>
        {others.length === 0 ? (
          <p className="text-muted-foreground">
            {latest == null
              ? "První zápis se tu objeví za chvíli."
              : "Zatím žádné. Každý další nahraný hovor přibude sem."}
          </p>
        ) : (
          <MeetingTiles meetings={others} />
        )}
      </section>
    </div>
  );
}
