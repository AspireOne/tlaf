import { settings } from "@tlaf/settings";

import {
  forgetAwaitedMeeting,
  readAwaitedMeetings,
  saveAwaitedMeeting,
  type AwaitedMeeting,
  type FinalStage,
  type NotesStage,
} from "#/shared/storage.ts";

import { api } from "./api-client.ts";

const CHECK_ALARM = "check-notes";
const DAY_MS = 24 * 60 * 60 * 1000;
const { checkNotesEveryMinutes, awaitNotesDays } = settings.extension;

type Options = {
  /** Whether the server has everything that was recorded in this take. */
  isDelivered: (takeId: number) => Promise<boolean>;
  onFinished: (meetingId: string, stage: FinalStage, title: string | null) => void;
};

/**
 * Finds out when the notes of recorded meetings are ready. Everything it knows is in storage,
 * because browsers stop an extension's background whenever it has nothing to do.
 */
export function createNotesWatch({ isDelivered, onFinished }: Options) {
  async function checkAll(): Promise<void> {
    const ended = [...(await readAwaitedMeetings())].filter(([, { endedAt }]) => endedAt != null);
    if (ended.length === 0) await chrome.alarms.clear(CHECK_ALARM);
    for (const [meetingId, meeting] of ended) {
      if (Date.now() - (meeting.endedAt ?? 0) > awaitNotesDays * DAY_MS) {
        console.warn("Gave up waiting for the notes of", meetingId);
        await forgetAwaitedMeeting(meetingId);
        continue;
      }
      // Notes made before the rest of the audio arrives are not the final ones.
      if (await isDelivered(meeting.takeId)) await check(meetingId, meeting);
    }
  }

  async function check(meetingId: string, before: AwaitedMeeting): Promise<void> {
    const found = await readStage(meetingId);
    const meeting = (await readAwaitedMeetings()).get(meetingId);
    // Recording went on while the server was answering.
    if (found == null || meeting?.takeId !== before.takeId) return;
    const { stage, title } = found;
    await saveAwaitedMeeting(meetingId, { ...meeting, stage });
    if (!isFinal(stage)) return;
    await forgetAwaitedMeeting(meetingId);
    onFinished(meetingId, stage, title);
  }

  chrome.alarms.onAlarm.addListener(({ name }) => {
    if (name === CHECK_ALARM) void checkAll();
  });

  const watch = () =>
    chrome.alarms.create(CHECK_ALARM, { periodInMinutes: checkNotesEveryMinutes });

  return {
    begin: (meetingId: string, { meetCode, takeId }: Pick<AwaitedMeeting, "meetCode" | "takeId">) =>
      saveAwaitedMeeting(meetingId, {
        ...{ meetCode, takeId, endedAt: null },
        stage: "transcribing",
      }),

    /** The take ended; from now on its notes are waited for. */
    async end(takeId: number): Promise<void> {
      for (const [meetingId, meeting] of await readAwaitedMeetings()) {
        if (meeting.takeId !== takeId) continue;
        await saveAwaitedMeeting(meetingId, { ...meeting, endedAt: Date.now() });
        await watch();
      }
    },

    async forget(takeId: number): Promise<void> {
      for (const [meetingId, meeting] of await readAwaitedMeetings()) {
        if (meeting.takeId === takeId) await forgetAwaitedMeeting(meetingId);
      }
    },

    /** The takes nobody has ended. */
    async readOpenTakes(): Promise<number[]> {
      const meetings = [...(await readAwaitedMeetings()).values()];
      return meetings.filter(({ endedAt }) => endedAt == null).map(({ takeId }) => takeId);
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
  meetingId: string,
): Promise<{ stage: NotesStage; title: string | null } | null> {
  try {
    const { data } = await api.GET("/api/meetings/{meetingId}/progress", {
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
