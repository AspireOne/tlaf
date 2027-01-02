import type { Generated } from "kysely";

/**
 * Kysely's view of the database. Every schema change in `./migrations/` needs one here too:
 * `./schema-check.ts` fails to compile when they differ.
 *
 * Names are camelCase here and snake_case in SQLite; `CamelCasePlugin` translates them.
 * Instants are ISO 8601 text (`#/shared/time.ts`). `…Ms` columns count milliseconds from the
 * start of the meeting. Booleans are 0 or 1.
 */
export interface Database {
  user: UserTable;
  session: SessionTable;
  allowedEmail: AllowedEmailTable;
  meeting: MeetingTable;
  meetingReader: MeetingReaderTable;
  take: TakeTable;
  audioChunk: AudioChunkTable;
  participant: ParticipantTable;
  speakingSpan: SpeakingSpanTable;
  channelProgress: ChannelProgressTable;
  segment: SegmentTable;
  actionItem: ActionItemTable;
  job: JobTable;
  serverSettings: ServerSettingsTable;
  oauthGrant: OauthGrantTable;
  oauthCode: OauthCodeTable;
  oauthToken: OauthTokenTable;
}

export interface UserTable {
  id: Generated<number>;
  /** Lowercase. */
  email: string;
  /** Their name at Google, as of the last sign-in. */
  name: string;
  /** Google's permanent ID of the person. Null until an account older than it signs in. */
  googleId: string | null;
  /** Their picture at Google, as of the last sign-in. */
  pictureUrl: string | null;
  isAdmin: number;
  /** Names and terms the owner wants spelled right, one per line. */
  glossary: Generated<string>;
  /** How the owner wants their notes written, in their own words. */
  noteInstructions: Generated<string>;
  createdAt: string;
  /** Since then the owner cannot sign in. Their meetings and share links stay. */
  deactivatedAt: string | null;
}

interface SessionTable {
  tokenHash: string;
  userId: number;
  expiresAt: string;
}

/** Somebody an administrator let in who has not signed in yet. Then an account replaces it. */
interface AllowedEmailTable {
  /** Lowercase. */
  email: string;
  createdAt: string;
}

export const MEETING_STATUSES = [
  "recording",
  "transcribing",
  "summarizing",
  "ready",
  "failed",
] as const;
export type MeetingStatus = (typeof MEETING_STATUSES)[number];

/** Who may open the share link, besides the readers the owner added: nobody, people with an account, or anyone. */
export const SHARE_ACCESS = ["none", "members", "anyone"] as const;
export type ShareAccess = (typeof SHARE_ACCESS)[number];

export interface MeetingTable {
  id: string;
  ownerId: number;
  /** The code in the Meet address, such as `abc-defg-hij`. Recurring calls reuse it. */
  meetCode: string;
  /** Null until Meet, the summary or the owner names it. */
  title: string | null;
  status: MeetingStatus;
  startedAt: string;
  durationMs: Generated<number>;
  /** The recorder's last sign of life. */
  lastContactAt: string;
  /** Which step failed; null unless `status` is `failed`. */
  error: JobKind | null;
  overview: string | null;
  /** The summary's topics as JSON (`TopicsSchema`). */
  topics: string | null;
  shareToken: string;
  shareAccess: Generated<ShareAccess>;
  hasPlayback: Generated<number>;
  audioDeletedAt: string | null;
  /** The id of the model that transcribes all of it, from `settings.transcription.models`. Null
   * in meetings older than the choice. */
  transcriptionModel: string | null;
}

/** Somebody the owner let read the meeting. It is among their meetings too. */
interface MeetingReaderTable {
  meetingId: string;
  userId: number;
}

/** One uninterrupted run of the recorder. Reloading the Meet tab starts another. */
interface TakeTable {
  id: Generated<number>;
  meetingId: string;
  offsetMs: number;
}

export interface AudioChunkTable {
  takeId: number;
  seq: number;
  meetingId: string;
  /** `mic` for the owner's microphone, otherwise one of Meet's audio outputs. */
  channel: string;
  startMs: number;
  endMs: number;
}

interface ParticipantTable {
  meetingId: string;
  /** Meet's ID of one participant's device. */
  deviceId: string;
  name: string;
}

/** Meet showed the participant as speaking. */
interface SpeakingSpanTable {
  meetingId: string;
  deviceId: string;
  startMs: number;
  endMs: number;
}

interface ChannelProgressTable {
  meetingId: string;
  channel: string;
  transcribedUntilMs: number;
}

export interface SegmentTable {
  id: Generated<number>;
  meetingId: string;
  channel: string;
  startMs: number;
  endMs: number;
  text: string;
  /** When each word of `text` starts, as a JSON array; words are what whitespace separates. Null
   * when the model does not tell, and in transcripts older than the column. */
  wordStartsMs: string | null;
  /** `text` as search compares it (`toSearchText`). */
  searchText: string;
  /** The speaker's name; null while unknown. */
  speaker: string | null;
}

interface ActionItemTable {
  id: Generated<number>;
  meetingId: string;
  text: string;
  assignee: string | null;
  atMs: number;
  done: Generated<number>;
}

/** `mix` runs beside the others; `transcribe` leads to `summarize`. */
export const JOB_KINDS = ["transcribe", "mix", "summarize"] as const;
export type JobKind = (typeof JOB_KINDS)[number];

/** A finished job's row is deleted. */
interface JobTable {
  id: Generated<number>;
  meetingId: string;
  kind: JobKind;
  state: "queued" | "running";
  attempts: Generated<number>;
  /** The last attempt did not reach the service it needs. It is tried again until it does. */
  unavailable: Generated<number>;
  runAfter: string;
}

/** What administrators change in the app. Always one row, which a migration has added. */
interface ServerSettingsTable {
  id: Generated<number>;
  /** Audio is deleted this many days after the last of it arrived. Transcripts and notes stay. */
  audioDays: number;
  /** The id of the model that writes the notes, from `settings.summary.models`. */
  notesModel: Generated<string>;
  /** The id of the model that transcribes new meetings, from `settings.transcription.models`. */
  transcriptionModel: Generated<string>;
}

/** An app that somebody let read their meetings. Its tokens go with it. */
interface OauthGrantTable {
  id: Generated<number>;
  userId: number;
  /** The address of the document in which the app describes itself. */
  clientId: string;
  clientName: string;
  createdAt: string;
  lastUsedAt: string | null;
}

/** What an app exchanges for its first tokens, right after somebody let it in. */
interface OauthCodeTable {
  codeHash: string;
  userId: number;
  clientId: string;
  clientName: string;
  redirectUri: string;
  codeChallenge: string;
  expiresAt: string;
  /** What the code was exchanged for; null until then. */
  grantId: number | null;
}

interface OauthTokenTable {
  tokenHash: string;
  grantId: number;
  kind: "access" | "refresh";
  expiresAt: string;
  /** When a refresh token was exchanged for new tokens. */
  usedAt: string | null;
}
