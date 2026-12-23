/** What the extension remembers in `chrome.storage.local`, where all its parts can read it. */

/** How far the server is with a recorded meeting. */
export type NotesStage = "transcribing" | "summarizing" | FinalStage;
/** `empty`: ready, but nobody spoke, so there is nothing to read. */
export type FinalStage = "ready" | "empty" | "failed";

/** A meeting recorded here whose notes are not ready yet. */
export type AwaitedMeeting = {
  meetCode: string;
  /** Its latest take. */
  takeId: number;
  /** When recording ended, in milliseconds since 1970; null while it goes on. */
  endedAt: number | null;
  stage: NotesStage;
  /** How many more times the server is asked. */
  checksLeft: number;
};

export const CORNERS = ["bottom-left", "bottom-right", "top-left", "top-right"] as const;
export type Corner = (typeof CORNERS)[number];

/** Where people put the bar, and whether they tucked it away. */
export type Placement = { corner: Corner; isTucked: boolean };

const PLACEMENT = "placement";
const MEETING_PREFIX = "meeting:";
const meetingKey = (meetingId: string) => `${MEETING_PREFIX}${meetingId}`;

export async function readPlacement(): Promise<Placement> {
  const stored = await chrome.storage.local.get<{ [PLACEMENT]?: Placement }>(PLACEMENT);
  return stored[PLACEMENT] ?? { corner: "bottom-left", isTucked: false };
}

export async function savePlacement(placement: Placement): Promise<void> {
  await chrome.storage.local.set({ [PLACEMENT]: placement });
}

export async function readAwaitedMeetings(): Promise<Map<string, AwaitedMeeting>> {
  const stored = await chrome.storage.local.get<Record<string, AwaitedMeeting>>(null);
  return new Map(
    Object.entries(stored)
      .filter(([key]) => key.startsWith(MEETING_PREFIX))
      .map(([key, meeting]) => [key.slice(MEETING_PREFIX.length), meeting]),
  );
}

export const saveAwaitedMeeting = (meetingId: string, meeting: AwaitedMeeting) =>
  chrome.storage.local.set({ [meetingKey(meetingId)]: meeting });

export const forgetAwaitedMeeting = (meetingId: string) =>
  chrome.storage.local.remove(meetingKey(meetingId));

/** Calls back with every new stage of a meeting. */
export function watchStage(meetingId: string, onStage: (stage: NotesStage) => void): void {
  chrome.storage.local.onChanged.addListener((changes) => {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Written above.
    const meeting = changes[meetingKey(meetingId)]?.newValue as AwaitedMeeting | undefined;
    if (meeting != null) onStage(meeting.stage);
  });
}
