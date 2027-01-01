import { Link, useNavigate } from "@tanstack/react-router";

import { meetingName } from "@/features/meetings/lib/meeting-name";
import { refetchMeetingsEvery } from "@/features/meetings/lib/polling";
import { $api } from "@/shared/api/client";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/shared/ui/breadcrumb";
import { LoadError } from "@/shared/ui/load-error";

import { MeetingMenu } from "./meeting-menu";
import { MeetingSkeleton } from "./meeting-skeleton";
import { MeetingView } from "./meeting-view";
import { ReprocessButton, RetryButton, TranscriptionModelName } from "./reprocess-button";
import { ShareControl } from "./share-control";
import { SharedBy } from "./shared-by";
import { TitleField } from "./title-field";
import { TitleHeading } from "./title-heading";

/** A meeting in the app: one's own, or for reading only one that a colleague shares. */
export function MeetingPage({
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
    { refetchInterval: ({ state: { data } }) => refetchMeetingsEvery(data && [data]) },
  );
  const setActionItem = $api.useMutation(
    "put",
    "/api/meetings/{meetingId}/action-items/{actionItemId}",
  );

  if (meeting == null) {
    return error == null ? <MeetingSkeleton /> : <LoadError error={error} />;
  }
  const { share, ownerName } = meeting;
  const name = meetingName(meeting.title);
  const leave = () => void navigate({ to: "/" });
  return (
    <>
      <title>{`${name} · Tl;Af`}</title>
      <MeetingView
        meeting={meeting}
        openAtMs={openAtMs}
        audioUrl={`/api/meetings/${meetingId}/audio`}
        breadcrumbs={
          <Breadcrumb className="mb-5 workspace:hidden">
            <BreadcrumbList className="flex-nowrap">
              <BreadcrumbItem>
                <BreadcrumbLink render={<Link to="/meetings" />}>Schůzky</BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem className="min-w-0">
                <BreadcrumbPage className="truncate">{name}</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        }
        title={
          share == null ? (
            <TitleHeading title={name} />
          ) : (
            <TitleField meetingId={meetingId} title={meeting.title} />
          )
        }
        actions={
          <div className="flex shrink-0 items-center gap-2">
            {share == null ? (
              <SharedBy ownerName={ownerName} />
            ) : (
              <ShareControl
                meetingId={meetingId}
                share={share}
                isRecording={meeting.status === "recording"}
              />
            )}
            <MeetingMenu meeting={meeting} onGone={leave} />
          </div>
        }
        onConnectAi={() => void navigate({ to: "/settings/apps" })}
        {...(share != null && {
          reprocess: {
            summary: <ReprocessButton meeting={meeting} part="summary" />,
            transcript: (
              <>
                <TranscriptionModelName id={meeting.transcriptionModel} />
                <ReprocessButton meeting={meeting} part="transcript" />
              </>
            ),
            retry: <RetryButton meeting={meeting} />,
          },
          onToggleActionItem: ({ id, done }) =>
            setActionItem.mutateAsync({
              params: { path: { meetingId, actionItemId: id } },
              body: { done: !done },
            }),
        })}
      />
    </>
  );
}
