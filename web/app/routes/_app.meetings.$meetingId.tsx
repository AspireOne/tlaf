import { createFileRoute } from "@tanstack/react-router";

import { OwnMeetingPage } from "@/features/meetings/ui/own-meeting-page";

export const Route = createFileRoute("/_app/meetings/$meetingId")({ component: MeetingRoute });

function MeetingRoute() {
  const { meetingId } = Route.useParams();
  return <OwnMeetingPage key={meetingId} meetingId={meetingId} />;
}
