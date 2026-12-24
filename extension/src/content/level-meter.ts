import { element } from "#/shared/elements.ts";

const BARS = 5;
/** Quieter sounds than this do not move the meter. */
const FLOOR_DB = -40;

/** The latest moments of sound, oldest first, as little columns that move along. */
export function createLevelMeter() {
  const columns = Array.from({ length: BARS }, () => element("i", ""));
  const node = element("span", "meter", ...columns);
  node.ariaHidden = "true";
  let levels = columns.map(() => 0);

  return {
    element: node,
    push(peak: number): void {
      levels = [...levels.slice(1), loudness(peak)];
      columns.forEach((column, index) =>
        column.style.setProperty("--level", String(levels[index] ?? 0)),
      );
    },
  };
}

/** How loud a peak sounds, from 0 to 1. */
const loudness = (peak: number) =>
  Math.min(1, Math.max(0, 1 - (20 * Math.log10(Math.max(peak, 1e-5))) / FLOOR_DB));
