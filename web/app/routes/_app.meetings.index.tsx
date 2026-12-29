import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { MeetingList } from "@/features/meetings/ui/meeting-list";
import { FirstSteps } from "@/shell/first-steps";

/** `person` is the account whose shared meetings to show. */
const SearchSchema = z.object({ person: z.int().positive().optional().catch(undefined) });

export const Route = createFileRoute("/_app/meetings/")({
  validateSearch: SearchSchema,
  component: MeetingsRoute,
});

function MeetingsRoute() {
  const { person } = Route.useSearch();
  return (
    <>
      <title>Schůzky · Tl;Af</title>
      <MeetingList personId={person} firstSteps={<FirstSteps />} />
    </>
  );
}
