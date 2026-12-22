import styles from "./widget.css?text";

import type { RecordingFailure, UploadProblem } from "#/shared/messages.ts";

export type View =
  | { view: "hidden" }
  | { view: "ready" }
  | { view: "starting" }
  | { view: "recording"; startedAt: number }
  | { view: "stopping" }
  | { view: "done"; meetingId: string }
  | { view: "error"; reason: RecordingFailure };

type Handlers = {
  onStart: () => void;
  onStop: () => void;
  onOpenMeeting: (meetingId: string) => void;
  onSignIn: () => void;
};

const FAILURES: Record<RecordingFailure, string> = {
  "signed-out": "Nejdřív se přihlaste do Tl;Af",
  "already-recording": "Tento hovor už nahrává někdo jiný",
  offline: "Server Tl;Af neodpovídá",
  failed: "Nahrávání se nepodařilo spustit",
  interrupted:
    "Rozšíření se aktualizovalo a nahrávání skončilo. Obnovte stránku a nahrávejte znovu",
};

const PROBLEMS: Record<Exclude<UploadProblem, null>, string> = {
  offline: "Server neodpovídá, nahrávka zatím čeká v prohlížeči",
  "signed-out": "Přihlaste se do Tl;Af, nahrávka zatím čeká v prohlížeči",
};

/** The small bar in the corner of Meet. */
export function createWidget(handlers: Handlers) {
  const host = document.createElement("tlaf-widget");
  // Meet's styles stay out, and ours stay in.
  const root = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = styles;
  const bar = document.createElement("div");
  bar.className = "bar";
  bar.role = "status";
  root.append(style, bar);

  let current: View = { view: "hidden" };
  let problem: UploadProblem = null;

  function render(): void {
    host.hidden = current.view === "hidden";
    bar.replaceChildren(...content(current));
    if (!host.isConnected) document.documentElement.append(host);
  }

  function content(state: View): Node[] {
    switch (state.view) {
      case "hidden":
        return [];
      case "ready":
        return [button("Nahrávat", handlers.onStart, "record")];
      case "starting":
        return [text("Spouštím nahrávání…")];
      case "recording":
        return [
          element("span", "live-dot"),
          element("span", "time", formatElapsed(Date.now() - state.startedAt)),
          ...(problem == null ? [] : [text(PROBLEMS[problem])]),
          ...(problem === "signed-out" ? [button("Přihlásit", handlers.onSignIn)] : []),
          button("Ukončit", handlers.onStop),
        ];
      case "stopping":
        return [text("Ukončuji nahrávání…")];
      case "done":
        return [
          text("Nahráno, připravuji zápis"),
          button("Otevřít", () => handlers.onOpenMeeting(state.meetingId)),
          button("Zavřít", () => show({ view: "hidden" })),
        ];
      case "error":
        return [
          text(FAILURES[state.reason]),
          ...(state.reason === "signed-out" ? [button("Přihlásit", handlers.onSignIn)] : []),
          ...(state.reason === "interrupted" ? [] : [button("Zkusit znovu", handlers.onStart)]),
        ];
    }
  }

  function show(next: View): void {
    current = next;
    render();
  }

  setInterval(() => {
    const time = bar.querySelector(".time");
    if (current.view === "recording" && time != null) {
      time.textContent = formatElapsed(Date.now() - current.startedAt);
    }
  }, 500);

  return {
    show,
    /** After the call, the link to the finished recording stays. */
    hideUnlessDone(): void {
      if (current.view !== "done") show({ view: "hidden" });
    },
    setProblem(next: UploadProblem): void {
      problem = next;
      if (current.view === "recording") render();
    },
  };
}

function element(tag: string, className: string, content = ""): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = content;
  return node;
}

const text = (content: string) => element("span", "text", content);

function button(label: string, onClick: () => void, className = ""): HTMLElement {
  const node = element("button", className, label);
  node.addEventListener("click", onClick);
  return node;
}

/** @internal Exported for its test. */
export function formatElapsed(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60];
  const hours = Math.floor(seconds / 3600);
  return (hours > 0 ? [hours, ...parts] : parts)
    .map((part, index) => (index === 0 ? String(part) : String(part).padStart(2, "0")))
    .join(":");
}
