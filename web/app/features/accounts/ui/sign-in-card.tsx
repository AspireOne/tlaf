import { Link } from "@tanstack/react-router";
import { cn } from "cn";

import { buttonVariants } from "@/shared/ui/button";

import { AuthCard } from "./auth-card";
import { GoogleLogo } from "./google-logo";

/** Why somebody who chose an account at Google is not signed in. */
const REFUSALS = {
  no_access:
    "Tento účet Google sem nemá přístup. Požádejte správce, ať vás přidá, nebo zvolte jiný účet.",
  deactivated: "Váš účet je deaktivovaný. Obraťte se na správce.",
  failed: "Přihlášení se nepovedlo. Zkuste to znovu.",
};

export type SignInRefusal = keyof typeof REFUSALS;

/** `next` is the page of the app to go to afterwards. */
export function SignInCard({ next, refusal }: { next: string; refusal: SignInRefusal | null }) {
  return (
    <AuthCard title="Přihlášení">
      {refusal != null && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          {REFUSALS[refusal]}
        </p>
      )}
      {/* Not a request but a visit: the server leads the browser on to Google. */}
      <a
        href={`/api/session/google?${new URLSearchParams({ next }).toString()}`}
        className={cn(buttonVariants({ variant: "outline", size: "lg" }), "w-full")}
      >
        <GoogleLogo />
        Přihlásit se přes Google
      </a>
      <Link
        to="/privacy"
        className="mt-6 inline-block text-sm font-medium text-link underline-offset-4 hover:underline"
      >
        Co se děje s nahrávkami
      </Link>
    </AuthCard>
  );
}
