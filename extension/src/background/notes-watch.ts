import { settings } from "@tlaf/settings";

import {
  forgetAwaitedMeeting,
  readAwaitedMeetings,
  saveAwaitedMeeting,
  type AwaitedMeeting,
  type FinalStage,
  type NotesStage,
} from "#/shared/storage.ts";

import { createApi } from "./api-client.ts";

import type { Take } from "#/shared/messages.ts";

const CHECK_ALARM = "check-notes";
const DAY_MS = 24 * 60 * 60 * 1000;
const { checkNotesEveryMinutes, awaitNotesDays } = settings.extension;

export type FinishedNotes = {
  server: string;
  meetingId: string;
  stage: FinalStage;
  title: string | null;
};

type Options = {
  /** Whether the server has everything that was recorded in this take. */
  isDelivered: (take: Take) => Promise<boolean>;
  onFinished: (notes: FinishedNotes) => void;
  /** Nothing more is asked about one of the server's meetings. */
  onForgotten: (server: string) => void;
};

/**
 * Finds out when the notes of recorded meetings are ready. Everything it knows is in storage,
 * because browsers stop an extension's background whenever it has nothing to do.
 */
export function createNotesWatch({ isDelivered, onFinished, onForgotten }: Options) {
  let lastChange = Promise.resolve();
  /** One after another: a server can answer so fast that a take is forgotten while it is ending. */
  const inTurn = (change: () => Promise<void>) =>
    (lastChange = lastChange.catch(() => undefined).then(change));

  async function forget(meeting: AwaitedMeeting): Promise<void> {
    await forgetAwaitedMeeting(meeting);
    onForgotten(meeting.take.server);
  }

  /** The notes are only waited for once, however many takes the meeting has. */
  async function forgetEarlierTakes({ take, meetingId }: AwaitedMeeting): Promise<void> {
    if (meetingId == null) return;
    for (const other of await readAwaitedMeetings()) {
      const isEarlier = other.take.takeId !== take.takeId && other.endedAt != null;
      if (isEarlier && other.meetingId === meetingId) await forget(other);
    }
  }

  async function checkAll(): Promise<void> {
    const ended = (await readAwaitedMeetings()).filter(({ endedAt }) => endedAt != null);
    if (ended.length === 0) await chrome.alarms.clear(CHECK_ALARM);
    for (const meeting of ended) {
      const { meetingId } = meeting;
      // Notes made before the rest of the audio arrives are not the final ones. It may take longer
      // than people are willing to wait for notes.
      if (meetingId == null || !(await isDelivered(meeting.take))) continue;
      if (Date.now() - (meeting.endedAt ?? 0) > awaitNotesDays * DAY_MS) {
        console.warn("Gave up waiting for the notes of", meetingId);
        await forget(meeting);
        continue;
      }
      await check(meetingId, meeting);
    }
  }

  async function check(meetingId: string, before: AwaitedMeeting): Promise<void> {
    const { server, takeId } = before.take;
    const found = await readStage(server, meetingId);
    const meeting = (await readAwaitedMeetings()).find(({ take }) => take.takeId === takeId);
    // Recording went on while the server was answering.
    if (found == null || meeting == null) return;
    const { stage, title } = found;
    await saveAwaitedMeeting({ ...meeting, stage });
    if (!isFinal(stage)) return;
    onFinished({ server, meetingId, stage, title });
    await forget(meeting);
  }

  chrome.alarms.onAlarm.addListener(({ name }) => {
    if (name === CHECK_ALARM) void checkAll();
  });

  const watch = () =>
    chrome.alarms.create(CHECK_ALARM, { periodInMinutes: checkNotesEveryMinutes });

  return {
    begin: (begun: Pick<AwaitedMeeting, "take" | "meetingId" | "meetCode">) =>
      inTurn(async () => {
        const meeting = { ...begun, endedAt: null, stage: "transcribing" } as const;
        await saveAwaitedMeeting(meeting);
        await forgetEarlierTakes(meeting);
      }),

    /** The server knows now which meeting a take belongs to. */
    file: (takeId: number, meetingId: string) =>
      inTurn(async () => {
        for (const meeting of await readAwaitedMeetings()) {
          if (meeting.take.takeId !== takeId) continue;
          // From now on its notes can be waited for, however long ago the call was.
          const endedAt = meeting.endedAt == null ? null : Date.now();
          const filed = { ...meeting, meetingId, endedAt };
          await saveAwaitedMeeting(filed);
          await forgetEarlierTakes(filed);
        }
      }),

    /** The take ended; from now on its notes are waited for. */
    end: (takeId: number) =>
      inTurn(async () => {
        for (const meeting of await readAwaitedMeetings()) {
          if (meeting.take.takeId !== takeId) continue;
          await saveAwaitedMeeting({ ...meeting, endedAt: Date.now() });
          await watch();
        }
      }),

    forgetWhere: (isUnwanted: (take: Take) => boolean) =>
      inTurn(async () => {
        for (const meeting of await readAwaitedMeetings()) {
          if (isUnwanted(meeting.take)) await forget(meeting);
        }
      }),

    /** The servers that are still to be asked. */
    async servers(): Promise<string[]> {
      return (await readAwaitedMeetings()).map(({ take }) => take.server);
    },

    /** The takes nobody has ended. */
    async readOpenTakes(): Promise<Take[]> {
      return (await readAwaitedMeetings())
        .filter(({ endedAt }) => endedAt == null)
        .map(({ take }) => take);
    },

    /** Goes on after a restart of the browser, which may have dropped the alarm. */
    async resume(): Promise<void> {
      if ((await readAwaitedMeetings()).length === 0) return;
      if ((await chrome.alarms.get(CHECK_ALARM)) == null) await watch();
    },
  };
}

const isFinal = (stage: NotesStage): stage is FinalStage =>
  stage === "ready" || stage === "empty" || stage === "failed";

/**
 * Null when the server does not say now. That includes a meeting it does not know: it looks the
 * same when another account is signed in, and the right one may come back.
 */
async function readStage(
  server: string,
  meetingId: string,
): Promise<{ stage: NotesStage; title: string | null } | null> {
  try {
    const { data } = await createApi(server).GET("/api/meetings/{meetingId}/progress", {
      params: { path: { meetingId } },
    });
    if (data == null) return null;
    const { status, title, hasNotes } = data;
    switch (status) {
      case "recording":
        // The server ends it soon by itself, if nobody else does.
        return { stage: "transcribing", title };
      case "ready":
        return { stage: hasNotes ? "ready" : "empty", title };
      case "transcribing":
      case "summarizing":
      case "failed":
        return { stage: status, title };
    }
  } catch (error) {
    console.warn("Could not ask for the notes", error);
    return null;
  }
}
