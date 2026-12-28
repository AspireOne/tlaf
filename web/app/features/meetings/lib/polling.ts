import type { components } from "@generated/api/schema";

type Meeting = Pick<components["schemas"]["MeetingContent"], "status"> & {
  /** Only known for a single meeting. The list does not show it. */
  audioPending?: boolean;
};

/** How often a meeting still being processed is read again. */
export const POLL_MS = 3000;

/** How often somebody else's open meeting is read again: its owner may have closed it to others. */
export const CHECK_ACCESS_MS = 60_000;

/** Whether the server is still about to add something. */
export function isProcessing({ status, audioPending = false }: Meeting): boolean {
  return (
    audioPending || status === "recording" || status === "transcribing" || status === "summarizing"
  );
}
