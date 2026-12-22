import { createFileRoute } from "@tanstack/react-router";

import { SharedMeetingPage } from "@/features/meetings/ui/shared-meeting-page";
import { $api, ApiError } from "@/shared/api/client";
import { AppHeader } from "@/shell/app-header";
import { SignInRedirect } from "@/shell/sign-in-redirect";

export const Route = createFileRoute("/s/$shareToken")({ component: SharedRoute });

function SharedRoute() {
  const { shareToken } = Route.useParams();
  const { error } = $api.useQuery("get", "/api/shared/{shareToken}", {
    params: { path: { shareToken } },
  });
  if (error instanceof ApiError && error.code === "signed_out") {
    return <SignInRedirect />;
  }
  return (
    <div className="flex min-h-dvh flex-col">
      <AppHeader user={null} />
      <main className="flex flex-1 flex-col">
        <SharedMeetingPage shareToken={shareToken} />
      </main>
    </div>
  );
}
