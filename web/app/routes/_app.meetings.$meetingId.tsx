import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { OwnMeetingPage } from "@/features/meetings/ui/own-meeting-page";

/** `at` is the moment to open, in milliseconds. */
const SearchSchema = z.object({ at: z.number().nonnegative().optional().catch(undefined) });

export const Route = createFileRoute("/_app/meetings/$meetingId")({
  validateSearch: SearchSchema,
  component: MeetingRoute,
});

function MeetingRoute() {
  const { meetingId } = Route.useParams();
  const { at = null } = Route.useSearch();
  return <OwnMeetingPage key={`${meetingId}-${at ?? ""}`} meetingId={meetingId} openAtMs={at} />;
}
