/**
 * What the extension's three parts tell each other:
 *
 *   page (inside Meet, hears the audio) <-> content (the button) <-> background (uploads)
 */

/** One stretch of a channel's sound. Samples are 16-bit at `settings.recording.sampleRate`. */
export type AudioPiece = { channel: string; startMs: number; samples: Int16Array };

export type Activity = {
  /** How far into the recording this reaches. */
  untilMs: number;
  participants: { deviceId: string; name: string }[];
  speaking: { deviceId: string; startMs: number; endMs: number }[];
};

export type PageCommand = { type: "start" } | { type: "stop" };

export type PageEvent =
  | { type: "call"; inCall: boolean }
  | { type: "started" }
  | { type: "start-failed"; message: string }
  | { type: "audio"; piece: AudioPiece }
  | { type: "activity"; activity: Activity }
  /** The last event of a recording: everything before it has been sent. */
  | { type: "stopped" };

/** Something to send to the server. Kept in IndexedDB until the server has it. */
export type Upload =
  | {
      type: "audio";
      takeId: number;
      seq: number;
      channel: string;
      startMs: number;
      /** Extension messages are JSON, so the samples travel as base64. */
      samples: string;
    }
  | { type: "activity"; takeId: number; activity: Activity }
  | { type: "finish"; takeId: number };

/** Sent over the port a recording tab keeps open. The background ends the take when it closes. */
export type RecorderMessage =
  | { type: "recording"; takeId: number }
  | { type: "upload"; upload: Upload };

/** What stands in the way of uploading; null when nothing does. */
export type UploadProblem = "offline" | "signed-out" | null;

export type UploadState = { problem: UploadProblem };

export type StartRequest = { type: "start-recording"; meetCode: string; title: string | null };

export type StartFailure = "signed-out" | "already-recording" | "offline" | "failed";

/** `interrupted` needs a reload of the page: its connection to the extension is gone. */
export type RecordingFailure = StartFailure | "interrupted";

export type StartReply =
  | { ok: true; meetingId: string; takeId: number }
  | { ok: false; reason: StartFailure };

type OpenAppRequest = { type: "open-app"; path: string };

export type BackgroundRequest = StartRequest | OpenAppRequest;

export const RECORDER_PORT = "recorder";

/** Marks our messages among everything else that Meet's own scripts post to the window. */
const ENVELOPE = "tlaf";

type Direction = "to-page" | "from-page";

export function postToWindow(direction: "to-page", message: PageCommand): void;
export function postToWindow(direction: "from-page", message: PageEvent): void;
export function postToWindow(direction: Direction, message: PageCommand | PageEvent): void {
  window.postMessage({ envelope: ENVELOPE, direction, message }, window.location.origin);
}

export function onWindowMessage(direction: "to-page", listener: (m: PageCommand) => void): void;
export function onWindowMessage(direction: "from-page", listener: (m: PageEvent) => void): void;
export function onWindowMessage(direction: Direction, listener: (message: never) => void): void {
  window.addEventListener("message", ({ source, data }: MessageEvent<unknown>) => {
    if (source !== window || typeof data !== "object" || data == null) return;
    if (!("envelope" in data) || data.envelope !== ENVELOPE) return;
    if (!("direction" in data) || data.direction !== direction || !("message" in data)) return;
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Only `postToWindow` seals this envelope.
    listener(data.message as never);
  });
}
