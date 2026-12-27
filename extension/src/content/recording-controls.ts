import { button, element } from "#/shared/elements.ts";

import { createLevelMeter } from "./level-meter.ts";

/** An unanswered question whether to end the recording takes itself back. */
const CONFIRM_MS = 8000;

type Options = {
  onStop: () => void;
  /** Not once the call is over: then there is nothing left to stop by accident. */
  needsConfirming: () => boolean;
  /** Other nodes are to be shown now. */
  onChange: () => void;
};

/** The clock and the level of a recording, and a stop button that asks before it stops a call that goes on. */
export function createRecordingControls({ onStop, needsConfirming, onChange }: Options) {
  const meter = createLevelMeter();
  const clock = element("span", "clock");
  clock.role = "timer";
  let isAsking = false;
  let askTimer: ReturnType<typeof setTimeout> | undefined;

  function ask(next: boolean): void {
    clearTimeout(askTimer);
    if (next) askTimer = setTimeout(() => ask(false), CONFIRM_MS);
    if (isAsking === next) return;
    isAsking = next;
    onChange();
  }

  return {
    question: () => (isAsking ? "Ukončit nahrávání?" : null),

    nodes(): Node[] {
      if (!isAsking) {
        const stop = button("", () => (needsConfirming() ? ask(true) : onStop()), "stop");
        stop.append(element("span", "stop-label", "Ukončit"));
        stop.ariaLabel = "Ukončit nahrávání";
        return [element("span", "live", meter.element, clock), stop];
      }
      // Comes first, to be where the stop button was: an accidental second click changes nothing.
      const goOn = button("Nahrávat dál", () => ask(false), "plain");
      // Nor does a double click, wherever it lands.
      const finish = button("Ukončit", ({ detail }) => detail <= 1 && onStop(), "primary");
      return [
        element("span", "text", "Ukončit?"),
        element("span", "actions answers", goOn, finish),
      ];
    },

    /** What the recorder hears, about ten times a second. */
    showPulse(elapsedMs: number, peak: number): void {
      const time = formatElapsed(elapsedMs);
      if (clock.textContent !== time) clock.textContent = time;
      meter.push(peak);
    },

    /** Takes the question back, if it was asked. */
    reset: () => ask(false),
  };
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
