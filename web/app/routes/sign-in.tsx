import { createFileRoute, useRouter } from "@tanstack/react-router";
import { z } from "zod";

import { SignInForm } from "@/features/accounts/ui/sign-in-form";
import { announceAccountChange } from "@/shared/api/account-change";

const searchSchema = z.object({
  /** Where to go afterwards. Only a path of this app, so a link cannot lead people elsewhere. */
  next: z
    .string()
    .regex(/^\/(?![/\\])/u)
    .optional()
    .catch(undefined),
});

export const Route = createFileRoute("/sign-in")({
  validateSearch: searchSchema,
  component: SignInRoute,
});

function SignInRoute() {
  const { next = "/" } = Route.useSearch();
  const router = useRouter();
  return (
    <>
      <title>Přihlášení · Tl;Af</title>
      <SignInForm
        onSignedIn={() => {
          announceAccountChange();
          router.history.push(next);
        }}
      />
    </>
  );
}
