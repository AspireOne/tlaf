import type { components } from "@generated/api/schema";

type Meeting = Pick<components["schemas"]["MeetingContent"], "status"> & {
  /** Only known for a single meeting. The list does not show it. */
  audioPending?: boolean;
};

/** How often a meeting still being processed is read again. */
export const POLL_MS = 3000;

/** How often what others share is read again: they may have closed it meanwhile. */
export const CHECK_ACCESS_MS = 60_000;

/** Whether the server is still about to add something. */
export function isProcessing({ status, audioPending = false }: Meeting): boolean {
  return (
    audioPending || status === "recording" || status === "transcribing" || status === "summarizing"
  );
}

/** When to read meetings again: one's own only while they are processed, others' all the time. */
export function refetchMeetingsEvery(
  meetings: readonly (Meeting & { share: unknown })[] = [],
): number | false {
  if (meetings.some((meeting) => isProcessing(meeting))) return POLL_MS;
  return meetings.some(({ share }) => share == null) && CHECK_ACCESS_MS;
}
