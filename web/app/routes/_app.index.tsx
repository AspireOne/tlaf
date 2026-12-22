import { createFileRoute } from "@tanstack/react-router";

import { MeetingList } from "@/features/meetings/ui/meeting-list";
import { InstallGuide } from "@/shell/install-guide";

export const Route = createFileRoute("/_app/")({
  component: () => (
    <>
      <title>Schůzky · Tl;Af</title>
      <MeetingList emptyState={<Welcome />} />
    </>
  ),
});

function Welcome() {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-16 sm:px-6">
      <h1 className="text-3xl font-semibold text-balance">Nahrajte svůj první hovor</h1>
      <p className="mt-3 mb-8 text-lg text-pretty text-muted-foreground">
        Tl;Af nahrává přímo z karty s hovorem, takže se do něj nepřipojuje žádný robot. O nahrávání
        proto řekněte ostatním sami.
      </p>
      <InstallGuide />
    </div>
  );
}
