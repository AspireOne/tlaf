import { Link } from "@tanstack/react-router";
import { cn } from "cn";

import { Semicolon } from "@/shared/ui/semicolon";

/** The name of the app. Leads to the first page. */
export function Brand({ className }: { className?: string }) {
  return (
    <Link
      to="/"
      aria-label="Tl;Af"
      className={cn(
        "flex items-center gap-2.5 rounded-md font-heading text-xl font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        className,
      )}
    >
      <Semicolon className="h-7" />
      <span>Tl;Af</span>
    </Link>
  );
}
