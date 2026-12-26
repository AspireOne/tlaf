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

  async function forget(meetingId: string, { take }: AwaitedMeeting): Promise<void> {
    await forgetAwaitedMeeting(meetingId);
    onForgotten(take.server);
  }

  async function checkAll(): Promise<void> {
    const ended = [...(await readAwaitedMeetings())].filter(([, { endedAt }]) => endedAt != null);
    if (ended.length === 0) await chrome.alarms.clear(CHECK_ALARM);
    for (const [meetingId, meeting] of ended) {
      if (Date.now() - (meeting.endedAt ?? 0) > awaitNotesDays * DAY_MS) {
        console.warn("Gave up waiting for the notes of", meetingId);
        await forget(meetingId, meeting);
        continue;
      }
      // Notes made before the rest of the audio arrives are not the final ones.
      if (await isDelivered(meeting.take)) await check(meetingId, meeting);
    }
  }

  async function check(meetingId: string, before: AwaitedMeeting): Promise<void> {
    const { server, takeId } = before.take;
    const found = await readStage(server, meetingId);
    const meeting = (await readAwaitedMeetings()).get(meetingId);
    // Recording went on while the server was answering.
    if (found == null || meeting?.take.takeId !== takeId) return;
    const { stage, title } = found;
    await saveAwaitedMeeting(meetingId, { ...meeting, stage });
    if (!isFinal(stage)) return;
    onFinished({ server, meetingId, stage, title });
    await forget(meetingId, meeting);
  }

  chrome.alarms.onAlarm.addListener(({ name }) => {
    if (name === CHECK_ALARM) void checkAll();
  });

  const watch = () =>
    chrome.alarms.create(CHECK_ALARM, { periodInMinutes: checkNotesEveryMinutes });

  return {
    begin: (meetingId: string, { take, meetCode }: Pick<AwaitedMeeting, "take" | "meetCode">) =>
      saveAwaitedMeeting(meetingId, { take, meetCode, endedAt: null, stage: "transcribing" }),

    /** The take ended; from now on its notes are waited for. */
    end: (takeId: number) =>
      inTurn(async () => {
        for (const [meetingId, meeting] of await readAwaitedMeetings()) {
          if (meeting.take.takeId !== takeId) continue;
          await saveAwaitedMeeting(meetingId, { ...meeting, endedAt: Date.now() });
          await watch();
        }
      }),

    forgetWhere: (isUnwanted: (take: Take) => boolean) =>
      inTurn(async () => {
        for (const [meetingId, meeting] of await readAwaitedMeetings()) {
          if (isUnwanted(meeting.take)) await forget(meetingId, meeting);
        }
      }),

    /** The servers that are still to be asked. */
    async servers(): Promise<string[]> {
      return [...(await readAwaitedMeetings()).values()].map(({ take }) => take.server);
    },

    /** The takes nobody has ended. */
    async readOpenTakes(): Promise<Take[]> {
      const meetings = [...(await readAwaitedMeetings()).values()];
      return meetings.filter(({ endedAt }) => endedAt == null).map(({ take }) => take);
    },

    /** Goes on after a restart of the browser, which may have dropped the alarm. */
    async resume(): Promise<void> {
      if ((await readAwaitedMeetings()).size === 0) return;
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
