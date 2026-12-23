import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { AcceptInvitation } from "@/features/accounts/ui/accept-invitation";
import { announceAccountChange } from "@/shared/api/account-change";

export const Route = createFileRoute("/invite/$token")({ component: InviteRoute });

function InviteRoute() {
  const { token } = Route.useParams();
  const navigate = useNavigate();
  return (
    <>
      <title>Pozvánka · Tl;Af</title>
      <AcceptInvitation
        token={token}
        onAccepted={() => {
          announceAccountChange();
          void navigate({ to: "/" });
        }}
      />
    </>
  );
}
