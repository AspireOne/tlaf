// Generated from the migrations by `pnpm --filter server db:generate`. Do not edit.
import type { Generated } from "kysely";

export interface MigratedDatabase {
  actionItem: {
    id: Generated<number>;
    meetingId: string;
    text: string;
    assignee: string | null;
    atMs: number;
    done: Generated<number>;
  };
  allowedEmail: {
    email: string;
    createdAt: string;
  };
  audioChunk: {
    takeId: number;
    seq: number;
    meetingId: string;
    channel: string;
    startMs: number;
    endMs: number;
  };
  channelProgress: {
    meetingId: string;
    channel: string;
    transcribedUntilMs: number;
    lastSliceEndMs: Generated<number>;
  };
  job: {
    id: Generated<number>;
    meetingId: string;
    kind: string;
    state: string;
    attempts: Generated<number>;
    runAfter: string;
    unavailable: Generated<number>;
  };
  meeting: {
    id: string;
    ownerId: number;
    meetCode: string;
    title: string | null;
    status: string;
    startedAt: string;
    durationMs: Generated<number>;
    lastContactAt: string;
    error: string | null;
    overview: string | null;
    topics: string | null;
    shareToken: string;
    shareAccess: Generated<string>;
    hasPlayback: Generated<number>;
    audioDeletedAt: string | null;
    transcriptionModel: string | null;
  };
  meetingReader: {
    meetingId: string;
    userId: number;
  };
  participant: {
    meetingId: string;
    deviceId: string;
    name: string;
  };
  segment: {
    id: Generated<number>;
    meetingId: string;
    channel: string;
    startMs: number;
    endMs: number;
    text: string;
    searchText: string;
    speaker: string | null;
  };
  serverSettings: {
    id: Generated<number>;
    audioDays: number;
    notesModel: Generated<string>;
    transcriptionModel: Generated<string>;
  };
  session: {
    tokenHash: string;
    userId: number;
    expiresAt: string;
  };
  speakingSpan: {
    meetingId: string;
    deviceId: string;
    startMs: number;
    endMs: number;
  };
  take: {
    id: Generated<number>;
    meetingId: string;
    offsetMs: number;
  };
  user: {
    id: Generated<number>;
    email: string;
    name: string;
    isAdmin: number;
    glossary: Generated<string>;
    createdAt: string;
    noteInstructions: Generated<string>;
    googleId: string | null;
    deactivatedAt: string | null;
    pictureUrl: string | null;
  };
}
