import { isProcessing, POLL_MS } from "@/features/meetings/lib/polling";
import { $api, isRefusal } from "@/shared/api/client";
import { LoadError } from "@/shared/ui/load-error";
import { PageSpinner } from "@/shared/ui/page-spinner";

import { MeetingView } from "./meeting-view";
import { UNTITLED } from "./title-field";

/** What people see who were sent a link. */
export function SharedMeetingPage({ shareToken }: { shareToken: string }) {
  const { data: meeting, error } = $api.useQuery(
    "get",
    "/api/shared/{shareToken}",
    { params: { path: { shareToken } } },
    { refetchInterval: ({ state: { data } }) => data != null && isProcessing(data) && POLL_MS },
  );

  if (meeting == null || isRefusal(error)) {
    return error == null ? <PageSpinner /> : <LoadError error={error} />;
  }
  const title = meeting.title ?? UNTITLED;
  return (
    <>
      <title>{`${title} · Tl;Af`}</title>
      <MeetingView
        meeting={meeting}
        audioUrl={`/api/shared/${shareToken}/audio`}
        title={
          <h1 className="text-3xl leading-tight font-bold text-balance sm:text-4xl">{title}</h1>
        }
      />
    </>
  );
}
