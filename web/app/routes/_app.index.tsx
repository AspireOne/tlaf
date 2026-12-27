import { createFileRoute } from "@tanstack/react-router";

import { OverviewPage } from "@/features/meetings/ui/overview/overview-page";
import { $api } from "@/shared/api/client";
import { ExtensionNotice } from "@/shell/extension-notice";
import { FirstSteps } from "@/shell/first-steps";

export const Route = createFileRoute("/_app/")({ component: OverviewRoute });

function OverviewRoute() {
  const { data: user } = $api.useQuery("get", "/api/me");
  return (
    <>
      <title>Přehled · Tl;Af</title>
      {user != null && (
        <OverviewPage
          userName={user.name}
          notice={<ExtensionNotice />}
          firstSteps={<FirstSteps />}
        />
      )}
    </>
  );
}
