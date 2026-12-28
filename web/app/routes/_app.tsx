import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Outlet, useNavigate } from "@tanstack/react-router";

import { announceAccountChange } from "@/shared/api/account-change";
import { $api, ApiError } from "@/shared/api/client";
import { LoadError } from "@/shared/ui/load-error";
import { PageSpinner } from "@/shared/ui/page-spinner";
import { AppHeader } from "@/shell/app-header";
import { ConnectionBanner } from "@/shell/connection-banner";
import { SignInRedirect } from "@/shell/sign-in-redirect";

/** A page left open notices this soon that its account was locked, or its role changed. */
const CHECK_ACCOUNT_MS = 60_000;

/** Everything that needs an account. */
export const Route = createFileRoute("/_app")({ component: AppLayout });

function AppLayout() {
  const { data: user, error } = $api.useQuery("get", "/api/me", undefined, {
    refetchInterval: CHECK_ACCOUNT_MS,
  });
  const signOut = $api.useMutation("delete", "/api/session");
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  if (error instanceof ApiError && error.code === "signed_out") {
    return <SignInRedirect />;
  }
  if (user == null) return error == null ? <PageSpinner /> : <LoadError error={error} />;
  return (
    // Starts over when somebody else signs in, in another tab for example.
    <div key={user.id} className="flex min-h-dvh flex-col">
      <ConnectionBanner />
      <AppHeader
        user={user}
        isSigningOut={signOut.isPending}
        onSignOut={() =>
          signOut.mutate(
            {},
            {
              onSuccess: () => {
                // Nothing of this account may stay for the next one.
                queryClient.clear();
                announceAccountChange();
                void navigate({ to: "/sign-in" });
              },
            },
          )
        }
      />
      <main className="flex flex-1 flex-col">
        <Outlet />
      </main>
    </div>
  );
}
