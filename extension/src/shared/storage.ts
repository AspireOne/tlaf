/** What the extension remembers in `chrome.storage`, where all its parts can read it. */
import type { Take } from "./messages.ts";

/** How far the server is with a recorded meeting. */
export type NotesStage = "transcribing" | "summarizing" | FinalStage;
/** `empty`: ready, but nobody spoke, so there is nothing to read. */
export type FinalStage = "ready" | "empty" | "failed";

/** A meeting recorded here whose notes are not ready yet. */
export type AwaitedMeeting = {
  /** Its latest take. */
  take: Take;
  /** Null until the server knows about the recording. */
  meetingId: string | null;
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
const ACCOUNT = "account";
const SESSION = "session";
const TAKE_PREFIX = "take:";
const takeKey = (takeId: number) => `${TAKE_PREFIX}${takeId}`;

/** The server that new recordings go to, or null while the extension is not connected. */
export async function readServer(): Promise<string | null> {
  const stored = await chrome.storage.local.get<{ [SERVER]?: string }>(SERVER);
  return stored[SERVER] ?? null;
}

export const saveServer = (server: string) => chrome.storage.local.set({ [SERVER]: server });

export const forgetServer = () => chrome.storage.local.remove([SERVER, ACCOUNT]);

/** Whether the background has run since the browser started. The browser forgets it by itself. */
export async function isSessionKnown(): Promise<boolean> {
  return SESSION in (await chrome.storage.session.get(SESSION));
}

export const rememberSession = () => chrome.storage.session.set({ [SESSION]: true });

type Account = { server: string; userId: number };

/** Remembers who is signed in, for recordings that begin while the server cannot tell. */
export const saveAccount = (account: Account) => chrome.storage.local.set({ [ACCOUNT]: account });

export async function forgetAccount(server: string): Promise<void> {
  // The extension may be connected to another server by now.
  if ((await readUserId(server)) != null) await chrome.storage.local.remove(ACCOUNT);
}

/** Who was signed in to the server when it last told. Null when nobody was, or it never did. */
export async function readUserId(server: string): Promise<number | null> {
  const { account } = await chrome.storage.local.get<{ [ACCOUNT]?: Account }>(ACCOUNT);
  return account?.server === server ? account.userId : null;
}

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

export async function readAwaitedMeetings(): Promise<AwaitedMeeting[]> {
  const stored = await chrome.storage.local.get<Record<string, AwaitedMeeting>>(null);
  return Object.entries(stored)
    .filter(([key]) => key.startsWith(TAKE_PREFIX))
    .map(([, meeting]) => meeting);
}

export const saveAwaitedMeeting = (meeting: AwaitedMeeting) =>
  chrome.storage.local.set({ [takeKey(meeting.take.takeId)]: meeting });

export const forgetAwaitedMeeting = ({ take }: AwaitedMeeting) =>
  chrome.storage.local.remove(takeKey(take.takeId));

/** Calls back with what is known about the meeting of a take, now (null when that is nothing) and
 * after every change. */
export async function watchMeeting(
  takeId: number,
  onMeeting: (meeting: AwaitedMeeting | null) => void,
): Promise<void> {
  const key = takeKey(takeId);
  chrome.storage.local.onChanged.addListener((changes) => {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Written above.
    const meeting = changes[key]?.newValue as AwaitedMeeting | undefined;
    if (meeting != null) onMeeting(meeting);
  });
  const { [key]: meeting } = await chrome.storage.local.get<Record<string, AwaitedMeeting>>(key);
  onMeeting(meeting ?? null);
}
