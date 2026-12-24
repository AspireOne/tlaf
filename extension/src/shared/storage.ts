/** What the extension remembers in `chrome.storage.local`, where all its parts can read it. */
import type { Take } from "./messages.ts";

/** How far the server is with a recorded meeting. */
export type NotesStage = "transcribing" | "summarizing" | FinalStage;
/** `empty`: ready, but nobody spoke, so there is nothing to read. */
export type FinalStage = "ready" | "empty" | "failed";

/** A meeting recorded here whose notes are not ready yet. */
export type AwaitedMeeting = {
  /** Its latest take. */
  take: Take;
  meetCode: string;
  /** When recording ended, in milliseconds since 1970; null while it goes on. */
  endedAt: number | null;
  stage: NotesStage;
};

export const CORNERS = ["bottom-left", "bottom-right", "top-left", "top-right"] as const;
export type Corner = (typeof CORNERS)[number];

/** Where people put the bar, and whether they tucked it away. */
export type Placement = { corner: Corner; isTucked: boolean };

const SERVER = "server";
const PLACEMENT = "placement";
const MEETING_PREFIX = "meeting:";
const meetingKey = (meetingId: string) => `${MEETING_PREFIX}${meetingId}`;

/** The server that new recordings go to, or null while the extension is not connected. */
export async function readServer(): Promise<string | null> {
  const stored = await chrome.storage.local.get<{ [SERVER]?: string }>(SERVER);
  return stored[SERVER] ?? null;
}

export const saveServer = (server: string) => chrome.storage.local.set({ [SERVER]: server });

export const forgetServer = () => chrome.storage.local.remove(SERVER);

/** Calls back whenever the extension is connected to another server, or to none. */
export function watchServer(onServer: (server: string | null) => void): void {
  chrome.storage.local.onChanged.addListener((changes) => {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Written above.
    if (SERVER in changes) onServer((changes[SERVER].newValue ?? null) as string | null);
  });
}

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
