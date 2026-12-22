import type { components } from "@generated/api/schema";

type Meeting = Pick<components["schemas"]["MeetingContent"], "status">;

/** How often a meeting still being processed is read again. */
export const POLL_MS = 3000;

/** Whether the server is still about to add something. */
export function isProcessing({ status }: Meeting): boolean {
  return status === "recording" || status === "transcribing" || status === "summarizing";
}
