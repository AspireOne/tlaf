/**
 * What the extension's three parts tell each other:
 *
 *   page (inside Meet, hears the audio) <-> content (the bar) <-> background (uploads)
 */

/** One stretch of a channel's sound. Samples are 16-bit at `settings.recording.sampleRate`. */
export type AudioPiece = { channel: string; startMs: number; samples: Int16Array };

export type Activity = {
  /** How far into the recording this reaches. */
  untilMs: number;
  participants: { deviceId: string; name: string }[];
  speaking: { deviceId: string; startMs: number; endMs: number }[];
};

export type PageCommand =
  /** Asks the page script whether it is there, and for the call the tab is in. */
  { type: "hello" } | { type: "start" } | { type: "stop" };

/** Why the recording is probably no good, although it runs. */
export type SoundTrouble =
  /** Meet shows people speaking, but no sound comes. Meet may have changed. */
  | "unheard-speech"
  /** Nothing at all for a long while. */
  | "silence";

export type PageEvent =
  /** The answer to `hello`. */
  | { type: "hello"; version: string }
  /** The call this tab is in now, if any. */
  | { type: "call"; meetCode: string | null }
  | { type: "started" }
  | { type: "start-failed"; message: string }
  | { type: "audio"; piece: AudioPiece }
  | { type: "activity"; activity: Activity }
  /** What the recorder hears. `peak` is the loudest sample since the last one (1 is full scale).
   * Only sent while somebody can see the tab, or when the trouble changes. */
  | { type: "pulse"; elapsedMs: number; peak: number; trouble: SoundTrouble | null }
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

/** Sent over the port that a tab keeps open until the server has its whole recording. */
export type RecorderMessage =
  /** Always the first one. While `isRecording`, the background ends the take if the port closes. */
  | { type: "follow"; takeId: number; meetCode: string; isRecording: boolean }
  | { type: "upload"; upload: Upload };

/** What stands in the way of uploading. */
export type UploadProblem =
  | "offline"
  | "signed-out"
  /** Another account is signed in than the one that recorded. */
  | "other-account"
  /** The server cannot be reached and the disk is full, so there is nowhere to keep the audio. */
  | "storage";

export type BackgroundMessage =
  /** One more upload is safe with the background. Answers every `upload`, in order. */
  | { type: "accepted" }
  | { type: "uploads"; waiting: number; problem: UploadProblem | null }
  /** The server has the whole recording. */
  | { type: "delivered" }
  /** The server no longer wants the recording: its meeting was deleted. */
  | { type: "deleted" };

export type StartRequest = { type: "start-recording"; meetCode: string; title: string | null };

type StartFailure =
  | "signed-out"
  | "already-recording"
  | "already-recording-here"
  | "offline"
  | "failed";

export type RecordingFailure =
  | StartFailure
  /** The extension was updated or removed; this page's connection to it is gone. */
  | "interrupted"
  /** The page was opened before this version of the extension was there. */
  | "outdated-page"
  | "meeting-deleted";

export type StartReply =
  | { ok: true; meetingId: string; takeId: number }
  | { ok: false; reason: StartFailure };

type OpenAppRequest = { type: "open-app"; path: string };

export type BackgroundRequest = StartRequest | OpenAppRequest;

export const RECORDER_PORT = "recorder";

type Direction = "to-page" | "from-page";

const eventName = (direction: Direction) => `tlaf-${direction}`;

/**
 * Sends a message between the page and the content script. An event on the shared document, not
 * `postMessage`: it is delivered before this returns, so the end of a recording still gets
 * through while its tab is closing.
 */
export function sendAcross(direction: "to-page", message: PageCommand): void;
export function sendAcross(direction: "from-page", message: PageEvent): void;
export function sendAcross(direction: Direction, detail: PageCommand | PageEvent): void {
  document.dispatchEvent(new CustomEvent(eventName(direction), { detail }));
}

export function listenAcross(direction: "to-page", listener: (m: PageCommand) => void): void;
export function listenAcross(
  direction: "from-page",
  listener: (m: PageEvent) => void,
  signal: AbortSignal,
): void;
export function listenAcross(
  direction: Direction,
  listener: (message: never) => void,
  signal?: AbortSignal,
): void {
  document.addEventListener(
    eventName(direction),
    (event) => {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Only `sendAcross` sends these.
      listener((event as CustomEvent).detail as never);
    },
    signal == null ? {} : { signal },
  );
}
