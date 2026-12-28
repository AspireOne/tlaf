import { createFileRoute } from "@tanstack/react-router";

import { PeopleCard } from "@/features/accounts/ui/people-card";
import { $api } from "@/shared/api/client";

export const Route = createFileRoute("/_app/settings/_admin/people")({ component: PeopleRoute });

function PeopleRoute() {
  const { data: user } = $api.useQuery("get", "/api/me");
  return user == null ? null : <PeopleCard ownId={user.id} />;
}
