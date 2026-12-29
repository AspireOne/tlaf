import { createFileRoute } from "@tanstack/react-router";

import { PeoplePage } from "@/features/accounts/ui/people-page";
import { SharedMeetingsLink } from "@/features/meetings/ui/shared-meetings-link";
import { $api } from "@/shared/api/client";

export const Route = createFileRoute("/_app/people")({ component: PeopleRoute });

function PeopleRoute() {
  const { data: user } = $api.useQuery("get", "/api/me");
  if (user == null) return null;
  return (
    <PeoplePage
      user={user}
      renderSharedMeetings={(personId) => <SharedMeetingsLink personId={personId} />}
    />
  );
}
