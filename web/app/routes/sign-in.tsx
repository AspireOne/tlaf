import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useEffect, useEffectEvent } from "react";
import { z } from "zod";

import { SignInCard } from "@/features/accounts/ui/sign-in-card";
import { announceAccountChange } from "@/shared/api/account-change";
import { PageSpinner } from "@/shared/ui/page-spinner";

const searchSchema = z.object({
  /** Where to go afterwards. Only a path of this app, so a link cannot lead people elsewhere. */
  next: z
    .string()
    .regex(/^\/(?![/\\])/u)
    .optional()
    .catch(undefined),
  /** The server leads people back here from Google and says how it went. */
  result: z.enum(["signed_in", "no_access", "deactivated", "failed"]).optional().catch(undefined),
});

export const Route = createFileRoute("/sign-in")({
  validateSearch: searchSchema,
  component: SignInRoute,
});

function SignInRoute() {
  const { next = "/", result } = Route.useSearch();
  return (
    <>
      <title>Přihlášení · Tl;Af</title>
      {result === "signed_in" ? (
        <SignedIn next={next} />
      ) : (
        <SignInCard next={next} refusal={result ?? null} />
      )}
    </>
  );
}

/** Goes on to `next`, in place of this page, so that the way back does not lead through it. */
function SignedIn({ next }: { next: string }) {
  const router = useRouter();
  const goOn = useEffectEvent(() => {
    announceAccountChange();
    router.history.replace(next);
  });
  useEffect(() => goOn(), []);
  return <PageSpinner />;
}
