import { cn } from "cn";

import { $api } from "@/shared/api/client";
import { buttonVariants } from "@/shared/ui/button";

import { AuthCard } from "./auth-card";
import { GoogleLogo } from "./google-logo";

/** Why somebody who chose an account at Google is not signed in. */
const REFUSALS = {
  no_access: "Tento účet Google sem nemá přístup. Zkuste jiný.",
  deactivated: "Váš účet je deaktivovaný. Obraťte se na správce.",
  failed: "Přihlášení se nepovedlo. Zkuste to znovu.",
};

export type SignInRefusal = keyof typeof REFUSALS;

/** `next` is the page of the app to go to afterwards. */
export function SignInCard({ next, refusal }: { next: string; refusal: SignInRefusal | null }) {
  const { data: rules } = $api.useQuery("get", "/api/access/newcomers");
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
      {/* As high as its longest text, so that nothing moves once it is there. */}
      <p className="mt-4 min-h-10 text-sm text-pretty text-muted-foreground">
        {rules != null && describeRules(rules)}
      </p>
    </AuthCard>
  );
}

/** What somebody needs to know who has no account here yet. */
function describeRules({ domain, isEmpty }: { domain: string | null; isEmpty: boolean }): string {
  if (isEmpty) {
    const who = domain == null ? "kdo se přihlásí" : `kdo se přihlásí účtem Google z ${domain}`;
    return `Zatím tu nikdo není. Správcem bude první, ${who}.`;
  }
  return domain == null
    ? "Jste tu poprvé? Nejdřív vás musí přidat správce."
    : `Jste tu poprvé? Stačí účet Google z ${domain}. Ostatní musí přidat správce.`;
}
