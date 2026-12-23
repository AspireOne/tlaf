import { createFileRoute } from "@tanstack/react-router";

import { MeetingList } from "@/features/meetings/ui/meeting-list";
import { FirstSteps } from "@/shell/first-steps";

export const Route = createFileRoute("/_app/meetings/")({
  component: () => (
    <>
      <title>Schůzky · Tl;Af</title>
      <MeetingList firstSteps={<FirstSteps />} />
    </>
  ),
});
