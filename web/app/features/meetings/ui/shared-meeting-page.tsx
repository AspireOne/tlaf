import { meetingName } from "@/features/meetings/lib/meeting-name";
import { CHECK_ACCESS_MS, isProcessing, POLL_MS } from "@/features/meetings/lib/polling";
import { $api } from "@/shared/api/client";
import { LoadError } from "@/shared/ui/load-error";

import { MeetingSkeleton } from "./meeting-skeleton";
import { MeetingView } from "./meeting-view";
import { TitleHeading } from "./title-heading";

/** What people see who were sent a link. */
export function SharedMeetingPage({ shareToken }: { shareToken: string }) {
  const { data: meeting, error } = $api.useQuery(
    "get",
    "/api/shared/{shareToken}",
    { params: { path: { shareToken } } },
    {
      refetchInterval: ({ state: { data } }) =>
        data != null && (isProcessing(data) ? POLL_MS : CHECK_ACCESS_MS),
    },
  );

  if (meeting == null) {
    return error == null ? <MeetingSkeleton /> : <LoadError error={error} />;
  }
  const title = meetingName(meeting.title);
  return (
    <>
      <title>{`${title} · Tl;Af`}</title>
      <MeetingView
        meeting={meeting}
        audioUrl={`/api/shared/${shareToken}/audio`}
        title={<TitleHeading title={title} />}
      />
    </>
  );
}
