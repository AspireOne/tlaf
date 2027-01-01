import type { ReactNode } from "react";

/** Around skeletons. They appear only when loading takes a while, so quick pages do not flicker. */
export function Loading({ children }: { children: ReactNode }) {
  return (
    <div
      role="status"
      aria-label="Načítám"
      className="w-full animate-in delay-300 fill-mode-backwards fade-in"
    >
      {children}
    </div>
  );
}
