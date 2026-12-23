import { settings } from "@tlaf/settings";

import { UPLOAD_PROBLEMS } from "#/shared/texts.ts";

import type { RecordingFailure, SoundTrouble, UploadProblem } from "#/shared/messages.ts";
import type { NotesStage } from "#/shared/storage.ts";

export type View =
  | { view: "hidden" }
  /** `isContinuing`: this call was being recorded a moment ago, before a reload for example. */
  | { view: "ready"; isContinuing: boolean }
  | { view: "starting"; isSlow: boolean }
  | { view: "recording"; trouble: UploadProblem | SoundTrouble | null }
  | { view: "uploading"; problem: UploadProblem | null }
  | { view: "notes"; meetingId: string; stage: NotesStage }
  | { view: "failed"; reason: RecordingFailure };

export type Handlers = {
  onStart: () => void;
  onOpenMeeting: (meetingId: string) => void;
  onSignIn: () => void;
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
  /** Only for what stays although the call is over. */
  canClose?: boolean;
  /** For screen readers, when there is more to say than the text. */
  announcement?: string;
};

const TROUBLE: Record<UploadProblem | SoundTrouble, string> = {
  ...UPLOAD_PROBLEMS,
  offline: "Server neodpovídá. Nahrávám dál, zvuk zatím čeká v prohlížeči.",
  "signed-out": "Odhlásili jste se z Tl;Af. Nahrávám dál, ale zvuk čeká, až se přihlásíte.",
  "unheard-speech":
    "Někdo mluví, ale v nahrávce to není slyšet. Obnovte stránku a připojte se znovu.",
  silence: `Už ${settings.recording.silenceMinutes} minut nic neslyším. Slyšíte ostatní vy?`,
};

const WAITING_AFTER_CALL: Record<UploadProblem, string> = {
  ...UPLOAD_PROBLEMS,
  offline:
    "Server neodpovídá. Nahrávka čeká v prohlížeči a odešle se sama, i když tuto kartu zavřete.",
};

const FAILURES: Record<RecordingFailure, string> = {
  "signed-out": "Nejdřív se přihlaste do Tl;Af.",
  "already-recording": "Hovor už nahrává někdo jiný. Požádejte ho o odkaz na zápis.",
  "already-recording-here": "Tento hovor už nahráváte v jiné kartě.",
  offline: "Server Tl;Af neodpovídá. Zkontrolujte připojení.",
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
  const reload = { label: "Obnovit stránku", run: handlers.onReload, look: "primary" } as const;

  switch (state.view) {
    case "ready": {
      const label = state.isContinuing ? "Pokračovat v nahrávání" : "Nahrávat";
      return {
        ...{ text: null, tone: "calm", announcement: "Hovor můžete nahrávat v Tl;Af." },
        actions: [{ label, run: handlers.onStart, look: "record" }],
      };
    }
    case "starting": {
      const text = state.isSlow ? "Server odpovídá pomalu, ještě chvíli…" : "Spouštím nahrávání…";
      return { text, tone: "busy", actions: [] };
    }
    case "recording": {
      const { trouble } = state;
      if (trouble == null) {
        return { text: null, tone: "calm", actions: [], announcement: "Hovor se nahrává." };
      }
      const text = TROUBLE[trouble];
      const actions =
        trouble === "unheard-speech" ? [reload] : needsSignIn(trouble) ? [signIn] : [];
      return { text, tone: "trouble", actions };
    }
    case "uploading": {
      const { problem } = state;
      if (problem == null) return { text: "Odesílám nahrávku…", tone: "busy", actions: [] };
      return {
        ...{ text: WAITING_AFTER_CALL[problem], tone: "trouble", canClose: true },
        actions: needsSignIn(problem) ? [signIn] : [],
      };
    }
    case "notes": {
      const { stage, meetingId } = state;
      const open = { label: "Otevřít", run: () => handlers.onOpenMeeting(meetingId) };
      const isBusy = stage === "transcribing" || stage === "summarizing";
      return {
        text: NOTES[stage],
        tone: isBusy ? "busy" : stage === "failed" ? "trouble" : "calm",
        actions: [{ ...open, look: stage === "ready" ? "primary" : "plain" }],
        canClose: true,
      };
    }
    case "failed": {
      const { reason } = state;
      const actions: Action[] = {
        "signed-out": [signIn, retry],
        "already-recording": [retry],
        "already-recording-here": [retry],
        offline: [retry],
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

const needsSignIn = (trouble: UploadProblem | SoundTrouble) =>
  trouble === "signed-out" || trouble === "other-account";
