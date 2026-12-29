import { button, element } from "#/shared/elements.ts";

import { createLevelMeter } from "./level-meter.ts";

/** The clock and the level of a recording, and the button that stops it. */
export function createRecordingControls(onStop: () => void) {
  const meter = createLevelMeter();
  const clock = element("span", "clock");
  clock.role = "timer";

  return {
    nodes(): Node[] {
      const stop = button("", onStop, "stop");
      stop.append(element("span", "stop-label", "Ukončit"));
      stop.ariaLabel = "Ukončit nahrávání";
      return [element("span", "live", meter.element, clock), stop];
    },

    /** What the recorder hears, about ten times a second. */
    showPulse(elapsedMs: number, peak: number): void {
      const time = formatElapsed(elapsedMs);
      if (clock.textContent !== time) clock.textContent = time;
      meter.push(peak);
    },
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
