import { createFileRoute } from "@tanstack/react-router";

import { AppRequest } from "@/features/connected-apps/ui/app-request";
import { Page } from "@/shared/ui/page";

/** The server leads people here when an app asks for access. */
export const Route = createFileRoute("/_app/connect-app/$requestId")({
  component: ConnectAppRoute,
});

function ConnectAppRoute() {
  const { requestId } = Route.useParams();
  return (
    <Page>
      <title>Připojit aplikaci · Tl;Af</title>
      <div className="mx-auto w-full max-w-xl">
        <AppRequest key={requestId} requestId={requestId} />
      </div>
    </Page>
  );
}
