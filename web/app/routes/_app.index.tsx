import { createFileRoute } from "@tanstack/react-router";

import { OverviewPage } from "@/features/meetings/ui/overview/overview-page";
import { ExtensionNotice } from "@/shell/extension-notice";
import { FirstSteps } from "@/shell/first-steps";

export const Route = createFileRoute("/_app/")({
  component: () => (
    <>
      <title>Přehled · Tl;Af</title>
      <OverviewPage notice={<ExtensionNotice />} firstSteps={<FirstSteps />} />
    </>
  ),
});
