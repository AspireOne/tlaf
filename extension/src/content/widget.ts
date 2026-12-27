import { button, element, logo } from "#/shared/elements.ts";

import { enter, leave, move, resize, settle, tuck } from "./motion.ts";
import { makeMovable } from "./placement.ts";
import { createRecordingControls } from "./recording-controls.ts";
import { describe, type Handlers, type View } from "./views.ts";
import styles from "./widget.css?text";

import type { Corner, Placement } from "#/shared/storage.ts";

type Options = Handlers & { onStop: () => void; onPlace: (placement: Placement) => void };

/** The bar in the corner of Meet: says what goes on with the recording, and controls it. */
export function createWidget({ onPlace, onStop, ...handlers }: Options) {
  const host = document.createElement("tlaf-widget");
  host.hidden = true;
  // Meet's styles stay out, and ours stay in.
  const root = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = styles;
  const handle = button("", toggleTucked, "handle");
  handle.append(logo());
  handle.title = "Přetažením nebo šipkami lištu přesunete";
  const content = element("div", "content");
  const close = button("", handlers.onClose, "close");
  close.ariaLabel = "Zavřít";
  const bar = element("div", "bar", handle, content, close);
  bar.role = "group";
  bar.ariaLabel = "Tl;Af";
  const announcer = element("div", "announcer");
  announcer.role = "status";
  root.append(style, bar, announcer);

  const controls = createRecordingControls({
    onStop,
    needsConfirming: () => !isCallOver(current),
    onChange: render,
  });
  const progress = element("span", "progress");
  const countdown = element("span", "countdown");

  let current: View = { view: "hidden" };
  let corner: Corner = "bottom-left";
  /** What people chose while nothing needed their attention. */
  let prefersTucked = false;
  let isTucked = false;

  function render(): void {
    if (current.view === "hidden") {
      announcer.textContent = "";
      if (!host.hidden) leave(bar, () => (host.hidden = current.view === "hidden"));
      return;
    }
    if (!host.isConnected) document.documentElement.append(host);
    const before = host.hidden ? null : bar.getBoundingClientRect();
    const parts = [content, close];
    const partsBefore = parts.map((part) => part.getBoundingClientRect());
    const wasTucked = bar.classList.contains("tucked");
    const focused = root.activeElement;
    settle(bar);

    host.hidden = false;
    host.dataset["corner"] = corner;
    drawContent(current);
    // The keyboard stays on the bar when what it was on is gone.
    if (focused != null && !focused.checkVisibility()) {
      (content.querySelector("button") ?? handle).focus({ preventScroll: true });
    }
    if (before == null) enter(bar, corner.startsWith("top") ? -16 : 16);
    else if (isTucked === wasTucked) resize(bar, content, before);
    else tuck(bar, parts, { isTucked, before, partsBefore });
  }

  function drawContent(state: Exclude<View, { view: "hidden" }>): void {
    const face = describe(state, handlers);
    const { text, tone, actions, canClose, announcement } = face;
    const isRecording = state.view === "recording";
    const question = controls.question();
    bar.dataset["tone"] = tone;
    bar.classList.toggle("recording", isRecording);
    bar.classList.toggle("tucked", isTucked);
    handle.ariaLabel = isTucked ? "Rozbalit lištu Tl;Af" : "Sbalit lištu Tl;Af";
    close.hidden = canClose !== true;
    // While something is asked, everything else waits for the answer.
    const shownText = question == null ? text : null;
    const shownActions = question == null ? actions : [];
    content.replaceChildren(
      ...(shownText == null
        ? []
        : [element("span", "text", shownText, ...(face.hasCountdown === true ? [countdown] : []))]),
      ...(state.view === "uploading" && state.problem == null ? [progress] : []),
      ...(isRecording ? controls.nodes() : []),
      ...(shownActions.length === 0
        ? []
        : [element("span", "actions", ...shownActions.map((a) => button(a.label, a.run, a.look)))]),
    );
    const news = question ?? announcement ?? text;
    if (announcer.textContent !== news) announcer.textContent = news;
  }

  function toggleTucked(): void {
    isTucked = !isTucked;
    // Tucking a problem away says nothing about the next, calm recording.
    if (!needsAttention(current)) {
      prefersTucked = isTucked;
      onPlace({ corner, isTucked });
    }
    render();
  }

  function moveTo(next: Corner): void {
    const before = bar.getBoundingClientRect();
    corner = next;
    settle(host);
    host.style.transform = "";
    host.dataset["corner"] = corner;
    move(host, before, bar.getBoundingClientRect());
    onPlace({ corner, isTucked: prefersTucked });
  }

  makeMovable({ host, bar, handle, onMove: moveTo });
  bar.addEventListener("keydown", (event) => {
    if (event.key === "Escape") controls.reset();
    // Meet has shortcuts of its own, such as the space bar for the microphone.
    event.stopPropagation();
  });
  bar.addEventListener("keyup", (event) => event.stopPropagation());

  return {
    current: () => current,
    show(next: View): void {
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      current = next;
      // What needs attention is shown in full, until people tuck it away as well.
      isTucked = needsAttention(next) ? false : prefersTucked;
      if (next.view !== "recording" || isCallOver(next)) controls.reset();
      render();
    },
    /** Puts the bar where people left it the last time. */
    place(placement: Placement): void {
      ({ corner } = placement);
      prefersTucked = placement.isTucked;
      if (!needsAttention(current)) isTucked = prefersTucked;
      render();
    },
    showPulse: (elapsedMs: number, peak: number) => controls.showPulse(elapsedMs, peak),
    /** Changes only the number, without drawing the bar again. */
    showCountdown(seconds: number): void {
      countdown.textContent = `${seconds}\u00A0s.`;
    },
    /** How much of the recording is on the server, from 0 to 1. */
    showProgress: (done: number) => progress.style.setProperty("--done", String(done)),
    remove: () => host.remove(),
  };
}

const isCallOver = (state: View) => state.view === "recording" && state.trouble === "call-vanished";

/** Everything but the everyday states, which people may want out of the way. */
function needsAttention(state: View): boolean {
  switch (state.view) {
    case "hidden":
    case "not-connected":
    case "ready":
    case "starting":
      return false;
    case "recording":
      return state.trouble != null;
    case "uploading":
    case "notes":
    case "discarded":
    case "failed":
      return true;
  }
}
