import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { AcceptInvitation } from "@/features/accounts/ui/accept-invitation";

export const Route = createFileRoute("/invite/$token")({ component: InviteRoute });

function InviteRoute() {
  const { token } = Route.useParams();
  const navigate = useNavigate();
  return (
    <>
      <title>Pozvánka · Tl;Af</title>
      <AcceptInvitation token={token} onAccepted={() => void navigate({ to: "/" })} />
    </>
  );
}
