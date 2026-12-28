import type { ReactNode } from "react";

/** The look of a link in running text. */
export const textLink = "font-medium text-link underline-offset-4 hover:underline";

/** Leads to another website, in a new tab. */
export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={textLink}>
      {children}
    </a>
  );
}
