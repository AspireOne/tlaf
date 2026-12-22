import { createFileRoute, Navigate, useLocation } from "@tanstack/react-router";

import { SharedMeetingPage } from "@/features/meetings/ui/shared-meeting-page";
import { $api, ApiError } from "@/shared/api/client";
import { AppHeader } from "@/shell/app-header";

export const Route = createFileRoute("/s/$shareToken")({ component: SharedRoute });

function SharedRoute() {
  const { shareToken } = Route.useParams();
  const { href } = useLocation();
  const { error } = $api.useQuery("get", "/api/shared/{shareToken}", {
    params: { path: { shareToken } },
  });
  if (error instanceof ApiError && error.code === "signed_out") {
    return <Navigate to="/sign-in" search={{ next: href }} replace />;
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
