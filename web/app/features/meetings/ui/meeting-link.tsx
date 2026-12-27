import { Link } from "@tanstack/react-router";

import type { ReactNode } from "react";

/**
 * The name of a meeting on its card. The whole card opens the meeting, but the card itself is not a
 * link, because it also holds a button. Whatever else can be clicked there needs `relative z-1`.
 */
export function MeetingLink({ meetingId, children }: { meetingId: string; children: ReactNode }) {
  return (
    <Link
      to="/meetings/$meetingId"
      params={{ meetingId }}
      className="transition-colors outline-none group-hover/card:text-link after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
    >
      {children}
    </Link>
  );
}
