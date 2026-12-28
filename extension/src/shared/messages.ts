/**
 * What the extension's parts tell each other:
 *
 *   page (inside Meet, hears the audio) <-> content (the bar) <-> background (uploads)
 *                      connection (the extension's own page) <-> background
 */

/** One stretch of a channel's sound. Samples are 16-bit at `settings.recording.sampleRate`. */
export type AudioPiece = {
  /** Its number in the take. The server ignores a piece whose number it already has. */
  seq: number;
  channel: string;
  startMs: number;
  samples: Int16Array;
};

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
  /** The call has vanished, and counts as over in so many seconds. Null when it is back. */
  | { type: "vanished"; secondsLeft: number | null }
  | { type: "started" }
  | { type: "start-failed"; message: string }
  | { type: "audio"; piece: AudioPiece }
  | { type: "activity"; activity: Activity }
  /** What the recorder hears. `peak` is the loudest sample since the last one (1 is full scale).
   * Only sent while somebody can see the tab, or when the trouble changes. */
  | { type: "pulse"; elapsedMs: number; peak: number; trouble: SoundTrouble | null }
  /** The last event of a recording: everything before it has been sent. */
  | { type: "stopped" };

/** One recording, and the server it was started on. It goes to no other one, whatever the
 * extension is connected to by the time it is sent. */
export type Take = { server: string; takeId: number };

/** Something to send to the take's server. Kept in IndexedDB until the server has it. */
export type Upload = Take & UploadContent;

type UploadContent =
  /** The first upload of a take that began while the server could not be reached. */
  | {
      type: "start";
      meetCode: string;
      title: string | null;
      /** By this browser's clock, in milliseconds since 1970. */
      startedAt: number;
      /** Who was signed in. Null only in what a version before 2.3.1 has left waiting. */
      userId: number | null;
    }
  | {
      type: "audio";
      seq: number;
      channel: string;
      startMs: number;
      /** Extension messages are JSON, so the samples travel as base64. */
      samples: string;
    }
  | { type: "activity"; activity: Activity }
  | { type: "finish" };

/** Sent over the port that a tab keeps open until the server has its whole recording. */
export type RecorderMessage =
  /** Always the first one. While `isRecording`, the background ends the take if the port closes. */
  | ({ type: "follow"; meetCode: string; isRecording: boolean } & Take)
  | { type: "upload"; upload: Upload };

/** What stands in the way of uploading. */
export type UploadProblem =
  | "offline"
  | "signed-out"
  /** The browser no longer lets the extension talk to the server. */
  | "no-access"
  /** Another account is signed in than the one that recorded. */
  | "other-account"
  /** The server refused a part, probably because it is older or newer than the extension. */
  | "refused"
  /** The server cannot be reached and the disk is full, so there is nowhere to keep the audio. */
  | "storage";

export type BackgroundMessage =
  /** One more upload is safe with the background. Answers every `upload`, in order. */
  | { type: "accepted" }
  | { type: "uploads"; waiting: number; problem: UploadProblem | null }
  /** The server has the whole recording. */
  | { type: "delivered" }
  /** The server no longer wants the recording: its meeting was deleted. */
  | { type: "deleted" }
  /** The recording was too short, so the server did not keep it. */
  | { type: "discarded" };

export type StartRequest = { type: "start-recording"; meetCode: string; title: string | null };

type StartFailure =
  | "not-connected"
  | "no-access"
  | "signed-out"
  | "already-recording"
  | "already-recording-here"
  /** The server does not answer, and nobody is known to be signed in to it: whoever signs in next
   * would get the recording. */
  | "unknown-account"
  | "failed";

export type RecordingFailure =
  | StartFailure
  /** The extension was updated or removed; this page's connection to it is gone. */
  | "interrupted"
  /** The page was opened before this version of the extension was there. */
  | "outdated-page"
  | "meeting-deleted";

export type StartReply =
  /** `start` is what the tab has to upload first, unless the server knows about the take. */
  ({ ok: true; start: Upload | null } & Take) | { ok: false; reason: StartFailure };

/** Without a `server`, the connected one. */
type OpenAppRequest = { type: "open-app"; path: string; server?: string | undefined };

/** Only the extension's own page may ask for these. */
export type ConnectionRequest =
  /** Answered with a `ConnectionState`, or null when it cannot be read. */
  | { type: "read-connection" }
  /** Answered with a `ConnectReply`. */
  | { type: "connect"; server: string }
  | { type: "disconnect" }
  /** Gives up what still waits for a server that will not come back. Not for the connected one. */
  | { type: "discard"; server: string };

export type BackgroundRequest =
  | StartRequest
  | OpenAppRequest
  | { type: "open-connection" }
  /** From the web app: it was opened, or somebody signed in or out. */
  | { type: "check-account"; hasChanged: boolean }
  | ConnectionRequest;

/** What an address answers with. */
export type ServerStatus =
  | "ready"
  | "signed-out"
  | "no-access"
  | "offline"
  /** Something answers there, but it is not Tl;Af. */
  | "not-tlaf";

export type ConnectReply =
  | { ok: true }
  | { ok: false; reason: Exclude<ServerStatus, "ready" | "signed-out"> | "failed" };

/** A server that recordings still wait for, although the extension is not connected to it. */
export type Backlog = { server: string; problem: UploadProblem | null; isRecording: boolean };

export type ConnectionState = {
  connected: { server: string; status: ServerStatus } | null;
  backlogs: Backlog[];
};

export const sendToBackground = async <Reply = void>(request: BackgroundRequest): Promise<Reply> =>
  await chrome.runtime.sendMessage<BackgroundRequest, Reply>(request);

export const RECORDER_PORT = "recorder";

type Direction = "to-page" | "from-page";

/** Only in Firefox's content scripts: a copy of the value that the page may read. */
declare const cloneInto: (<Value>(value: Value, target: Window) => Value) | undefined;

const eventName = (direction: Direction) => `tlaf-${direction}`;

/** One more than ever seen necessary. Without a listener, none of them does anything. */
const ATTEMPTS = 3;

/**
 * Sends a message between the page and the content script. An event on the shared document, not
 * `postMessage`: it is delivered before this returns, so the end of a recording still gets
 * through while its tab is closing. Firefox may cancel the listener at that moment, so
 * what was not confirmed is sent again. Listeners must bear getting a message twice.
 */
export function sendAcross(direction: "to-page", message: PageCommand): void;
export function sendAcross(direction: "from-page", message: PageEvent): void;
export function sendAcross(direction: Direction, detail: PageCommand | PageEvent): void {
  // Firefox keeps the page from reading what a content script made.
  const readable = typeof cloneInto === "undefined" ? detail : cloneInto(detail, window);
  const isConfirmed = () =>
    !document.dispatchEvent(
      new CustomEvent(eventName(direction), { detail: readable, cancelable: true }),
    );
  for (let attempt = 0; attempt < ATTEMPTS && !isConfirmed(); attempt++);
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
      // Tells the sender that it got through.
      event.preventDefault();
    },
    signal == null ? {} : { signal },
  );
}
