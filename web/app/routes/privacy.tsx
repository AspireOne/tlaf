import { createFileRoute } from "@tanstack/react-router";

import { PrivacyPage } from "@/shell/privacy-page";
import { VisitorHeader } from "@/shell/visitor-header";

/** Also for people without an account, who may have been recorded. */
export const Route = createFileRoute("/privacy")({ component: PrivacyRoute });

function PrivacyRoute() {
  return (
    <div className="flex min-h-dvh flex-col">
      <title>Zásady ochrany soukromí · Tl;Af</title>
      <VisitorHeader />
      <main className="flex flex-1 flex-col">
        <PrivacyPage />
      </main>
    </div>
  );
}
