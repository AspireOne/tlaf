import { settings } from "@tlaf/settings";

import { UPLOAD_PROBLEMS } from "#/shared/texts.ts";

import type { RecordingFailure, SoundTrouble, UploadProblem } from "#/shared/messages.ts";
import type { NotesStage } from "#/shared/storage.ts";

export type View =
  | { view: "hidden" }
  /** The extension does not know yet which server to record to. */
  | { view: "not-connected" }
  /** `isContinuing`: this call was being recorded a moment ago, before a reload for example. */
  | { view: "ready"; isContinuing: boolean }
  | { view: "starting" }
  /** `call-vanished`: it probably ended, and the recording is about to. */
  | { view: "recording"; trouble: UploadProblem | SoundTrouble | "call-vanished" | null }
  | { view: "uploading"; problem: UploadProblem | null }
  /** `meetingId`: null when it is not known, so there is nothing to open. */
  | { view: "notes"; meetingId: string | null; stage: NotesStage }
  /** The recording was too short to keep. */
  | { view: "discarded"; isInCall: boolean }
  | { view: "failed"; reason: RecordingFailure };

export type Handlers = {
  onStart: () => void;
  onOpenMeeting: (meetingId: string) => void;
  onSignIn: () => void;
  /** To the extension's own page, about its server and the access to it. */
  onConnect: () => void;
  onReload: () => void;
  onClose: () => void;
};

type Action = {
  label: string;
  run: () => void;
  look: "record" | "primary" | "plain";
};

/** What the bar shows, besides the clock and the stop button of a recording. */
export type Face = {
  text: string | null;
  tone: "calm" | "busy" | "trouble";
  actions: Action[];
  /** The text ends with the seconds left. */
  hasCountdown?: boolean;
  /** Only for what stays although the call is over. */
  canClose?: boolean;
  /** For screen readers, when there is more to say than the text. */
  announcement?: string;
};

const TROUBLE: Record<UploadProblem | SoundTrouble, string> = {
  ...UPLOAD_PROBLEMS,
  offline: "Server neodpovídá. Nahrávám dál, zvuk se ukládá v prohlížeči a odešle se sám.",
  "signed-out": "Odhlásili jste se z Tl;Af. Nahrávám dál, ale zvuk čeká, až se přihlásíte.",
  "no-access": "Rozšíření ztratilo přístup k serveru. Nahrávám dál, zvuk čeká, až ho povolíte.",
  "unheard-speech":
    "Někdo mluví, ale v nahrávce to není slyšet. Obnovte stránku a připojte se znovu.",
  silence: `Už ${settings.recording.silenceMinutes} minut nic neslyším. Slyšíte ostatní vy?`,
};

const WAITING_AFTER_CALL: Record<UploadProblem, string> = {
  ...UPLOAD_PROBLEMS,
  offline:
    "Server neodpovídá. Nahrávka je uložená v prohlížeči a odešle se sama. Kartu můžete zavřít, prohlížeč nechte zapnutý.",
};

const NOT_CONNECTED = "Rozšíření Tl;Af ještě není připojené k serveru.";

const FAILURES: Record<RecordingFailure, string> = {
  "not-connected": NOT_CONNECTED,
  "no-access": "Rozšíření nemá v prohlížeči povolený přístup k serveru Tl;Af.",
  "signed-out": "Nejdřív se přihlaste do Tl;Af.",
  "already-recording": "Hovor už nahrává někdo jiný. Požádejte ho o odkaz na zápis.",
  "already-recording-here": "Tento hovor už nahráváte v jiné kartě.",
  failed: "Nahrávání se nepodařilo spustit.",
  interrupted: "Rozšíření Tl;Af se vypnulo, takže se nenahrává. Obnovte stránku.",
  "outdated-page":
    "Rozšíření Tl;Af je tu nově. Nahrávat půjde, až obnovíte stránku a připojíte se znovu.",
  "meeting-deleted": "Schůzku někdo v Tl;Af smazal, nahrávání proto skončilo.",
};

const NOTES: Record<NotesStage, string> = {
  transcribing: "Připravuji přepis…",
  summarizing: "Píšu zápis…",
  ready: "Zápis je hotový.",
  empty: "V nahrávce nikdo nemluví.",
  failed: "Zápis se nepodařilo připravit.",
};

export function describe(state: Exclude<View, { view: "hidden" }>, handlers: Handlers): Face {
  const signIn = { label: "Přihlásit", run: handlers.onSignIn, look: "primary" } as const;
  const retry = { label: "Zkusit znovu", run: handlers.onStart, look: "plain" } as const;
  const connect = { label: "Připojit", run: handlers.onConnect, look: "primary" } as const;
  const allow = { ...connect, label: "Povolit" } as const;
  const reload = { label: "Obnovit stránku", run: handlers.onReload, look: "primary" } as const;

  const solutions: Record<UploadProblem | SoundTrouble, Action[]> = {
    "signed-out": [signIn],
    "other-account": [signIn],
    "no-access": [allow],
    "unheard-speech": [reload],
    offline: [],
    storage: [],
    silence: [],
  };

  const record = { label: "Nahrávat", run: handlers.onStart, look: "record" } as const;

  switch (state.view) {
    case "not-connected":
      return { text: NOT_CONNECTED, tone: "calm", actions: [connect] };
    case "ready": {
      const label = state.isContinuing ? "Pokračovat v nahrávání" : record.label;
      return {
        ...{ text: null, tone: "calm", announcement: "Hovor můžete nahrávat v Tl;Af." },
        actions: [{ ...record, label }],
      };
    }
    case "starting":
      return { text: "Spouštím nahrávání…", tone: "busy", actions: [] };
    case "recording": {
      const { trouble } = state;
      if (trouble == null) {
        return { text: null, tone: "calm", actions: [], announcement: "Hovor se nahrává." };
      }
      if (trouble === "call-vanished") {
        return {
          ...{ text: "Hovor skončil. Ukončuji nahrávání za ", tone: "busy", actions: [] },
          hasCountdown: true,
          announcement: "Hovor skončil. Nahrávání se za chvíli ukončí.",
        };
      }
      return { text: TROUBLE[trouble], tone: "trouble", actions: solutions[trouble] };
    }
    case "uploading": {
      const { problem } = state;
      if (problem == null) return { text: "Odesílám nahrávku…", tone: "busy", actions: [] };
      return {
        ...{ text: WAITING_AFTER_CALL[problem], tone: "trouble", canClose: true },
        actions: solutions[problem],
      };
    }
    case "notes": {
      const { stage, meetingId } = state;
      const look = stage === "ready" ? "primary" : "plain";
      const run = () => meetingId != null && handlers.onOpenMeeting(meetingId);
      const isBusy = stage === "transcribing" || stage === "summarizing";
      return {
        text: NOTES[stage],
        tone: isBusy ? "busy" : stage === "failed" ? "trouble" : "calm",
        actions: meetingId == null ? [] : [{ label: "Otevřít", run, look }],
        canClose: true,
      };
    }
    case "discarded":
      return {
        text: `Nahrávka byla kratší než ${settings.recording.minSeconds} sekund, proto se neuložila.`,
        ...{ tone: "calm", canClose: true, actions: state.isInCall ? [record] : [] },
      };
    case "failed": {
      const { reason } = state;
      const actions: Action[] = {
        "not-connected": [connect],
        "no-access": [allow, retry],
        "signed-out": [signIn, retry],
        "already-recording": [retry],
        "already-recording-here": [retry],
        failed: [retry],
        "meeting-deleted": [],
        interrupted: [reload],
        "outdated-page": [reload],
      }[reason];
      return {
        ...{ text: FAILURES[reason], actions, canClose: !actions.includes(retry) },
        tone: reason === "outdated-page" ? "calm" : "trouble",
      };
    }
  }
}
