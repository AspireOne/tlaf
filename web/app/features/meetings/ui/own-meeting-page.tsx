import { Link, useNavigate } from "@tanstack/react-router";

import { isProcessing, POLL_MS } from "@/features/meetings/lib/polling";
import { $api, isRefusal } from "@/shared/api/client";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/shared/ui/breadcrumb";
import { LoadError } from "@/shared/ui/load-error";
import { PageSpinner } from "@/shared/ui/page-spinner";

import { MeetingMenu } from "./meeting-menu";
import { MeetingView } from "./meeting-view";
import { ReprocessButton, RetryButton } from "./reprocess-button";
import { ShareControl } from "./share-control";
import { TitleField, UNTITLED } from "./title-field";

export function OwnMeetingPage({
  meetingId,
  openAtMs,
}: {
  meetingId: string;
  openAtMs: number | null;
}) {
  const navigate = useNavigate();
  const params = { path: { meetingId } };
  const { data: meeting, error } = $api.useQuery(
    "get",
    "/api/meetings/{meetingId}",
    { params },
    { refetchInterval: ({ state: { data } }) => data != null && isProcessing(data) && POLL_MS },
  );
  const setActionItem = $api.useMutation(
    "put",
    "/api/meetings/{meetingId}/action-items/{actionItemId}",
  );

  if (meeting == null || isRefusal(error)) {
    return error == null ? <PageSpinner /> : <LoadError error={error} />;
  }
  return (
    <>
      <title>{`${meeting.title ?? "Schůzka"} · Tl;Af`}</title>
      <MeetingView
        meeting={meeting}
        openAtMs={openAtMs}
        audioUrl={`/api/meetings/${meetingId}/audio`}
        breadcrumbs={
          <Breadcrumb className="mb-5">
            <BreadcrumbList className="flex-nowrap">
              <BreadcrumbItem>
                <BreadcrumbLink render={<Link to="/meetings" />}>Schůzky</BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem className="min-w-0">
                <BreadcrumbPage className="truncate">{meeting.title ?? UNTITLED}</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        }
        title={<TitleField meetingId={meetingId} title={meeting.title} />}
        actions={
          <div className="flex shrink-0 items-center gap-2">
            <ShareControl meetingId={meetingId} share={meeting.share} />
            <MeetingMenu meeting={meeting} onDeleted={() => void navigate({ to: "/" })} />
          </div>
        }
        reprocess={{
          summary: <ReprocessButton meeting={meeting} part="summary" />,
          transcript: <ReprocessButton meeting={meeting} part="transcript" />,
          retry: <RetryButton meeting={meeting} />,
        }}
        onToggleActionItem={({ id, done }) =>
          setActionItem.mutate({
            params: { path: { meetingId, actionItemId: id } },
            body: { done: !done },
          })
        }
      />
    </>
  );
}
