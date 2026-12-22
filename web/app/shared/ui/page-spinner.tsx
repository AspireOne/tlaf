import { LoaderCircleIcon } from "lucide-react";

/** Appears only when loading takes a while, so quick pages do not flicker. */
export function PageSpinner() {
  return (
    <div
      role="status"
      className="flex flex-1 animate-in items-center justify-center py-24 delay-300 fill-mode-backwards fade-in"
    >
      <LoaderCircleIcon
        aria-label="Načítám"
        className="size-6 animate-spin text-muted-foreground"
      />
    </div>
  );
}
