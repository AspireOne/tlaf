import { Link } from "@tanstack/react-router";

import { Logo } from "@/shared/ui/logo";

/** The name of the app. Leads to the first page. */
export function Brand({ className }: { className?: string }) {
  return (
    <Link
      to="/"
      aria-label="Tl;Af"
      className="rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <Logo className={className} />
    </Link>
  );
}
