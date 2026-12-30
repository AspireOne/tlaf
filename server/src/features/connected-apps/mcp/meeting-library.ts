/**
 * Everything the tools need to know about meetings. `app.ts` supplies it, so that nothing here
 * depends on how meetings are stored. Every function only returns what this person may read.
 */
export type MeetingLibrary = {
  /** Newest first. */
  findMeetings: (userId: number, query: MeetingQuery) => Promise<FoundMeeting[]>;
  readMeeting: (userId: number, meetingId: string) => Promise<Meeting>;
  /** By the token of its share link. */
  readSharedMeeting: (userId: number, shareToken: string) => Promise<Meeting>;
  /** What was said with all of these words, newest meetings first. */
  searchTranscripts: (userId: number, words: string) => Promise<Quote[]>;
  /** From the meetings this person recorded, newest first. */
  listTasks: (userId: number, done: boolean) => Promise<{ items: ListedTask[]; hasMore: boolean }>;
};

type MeetingQuery = {
  /** All of these words are in the title or the notes. */
  words?: string | undefined;
  /** Part of the name of somebody who was there. */
  person?: string | undefined;
  /** It began at this moment or later. */
  since?: Temporal.Instant | undefined;
  /** It began before this moment. */
  before?: Temporal.Instant | undefined;
};

type MeetingFacts = {
  id: string;
  title: string | null;
  status: string;
  startedAt: string;
  durationMs: number;
};

export type FoundMeeting = MeetingFacts & {
  overview: string | null;
  people: string[];
  topics: string[];
  ownerName: string;
};

export type Meeting = MeetingFacts & {
  summary: {
    overview: string;
    topics: { heading: string; points: { text: string; atMs: number }[] }[];
    actionItems: Task[];
  } | null;
  transcript: { startMs: number; endMs: number; text: string; speaker: string | null }[];
};

type Task = { text: string; assignee: string | null; atMs: number; done: boolean };

export type ListedTask = Task & {
  meetingId: string;
  meetingTitle: string | null;
  meetingStartedAt: string;
};

export type Quote = {
  meetingId: string;
  title: string | null;
  startedAt: string;
  startMs: number;
  speaker: string | null;
  text: string;
};
