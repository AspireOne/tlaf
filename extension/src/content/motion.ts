/** The bar's movements. People who asked their system for less motion get none. */
const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)");
const EASING = "cubic-bezier(0.2, 0.8, 0.2, 1)";
/** Marks the movements that a newer one replaces. */
const CHANGE = "tlaf-change";
const RESIZE = { id: CHANGE, duration: 220, easing: EASING };
const TUCK = { id: CHANGE, duration: 360, easing: "cubic-bezier(0.4, 0, 0.1, 1)" };
const MOVE = { id: CHANGE, duration: 380, easing: EASING };

function animate(node: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
  return isReduced.matches ? null : node.animate(keyframes, options);
}

const sizeOf = ({ width, height }: DOMRect) => ({ width: `${width}px`, height: `${height}px` });

/** Slow enough to be noticed from the corner of the eye. */
export function enter(bar: HTMLElement, fromPx: number): void {
  const start = { opacity: 0, transform: `translateY(${fromPx}px) scale(0.96)` };
  animate(bar, [start, { opacity: 1, transform: "none" }], { duration: 420, easing: EASING });
}

export function leave(bar: HTMLElement, onGone: () => void): void {
  const animation = animate(bar, [{ opacity: 1 }, { opacity: 0 }], { duration: 150 });
  if (animation == null) onGone();
  else animation.addEventListener("finish", onGone);
}

/** Ends the change under way, so that the next one can measure where it leads. */
export function settle(node: HTMLElement): void {
  for (const animation of node.getAnimations({ subtree: true })) {
    if (animation.id === CHANGE) animation.cancel();
  }
}

/** From the size it had to its present one, with the new content fading in. */
export function resize(bar: HTMLElement, content: HTMLElement, before: DOMRect): void {
  animate(bar, [sizeOf(before), sizeOf(bar.getBoundingClientRect())], RESIZE);
  for (const part of content.children) animate(part, [{ opacity: 0 }, { opacity: 1 }], RESIZE);
}

type Tuck = { isTucked: boolean; before: DOMRect; partsBefore: DOMRect[] };

/**
 * Closes the bar over its parts, or opens it. They keep their size and place, so nothing wraps on
 * the way. A change of mind in the middle goes on from there.
 */
export function tuck(
  bar: HTMLElement,
  parts: HTMLElement[],
  { isTucked, before, partsBefore }: Tuck,
): void {
  const after = bar.getBoundingClientRect();
  const sizes = isTucked ? partsBefore : parts.map((part) => part.getBoundingClientRect());
  const partsWidth = sizes.reduce((sum, { width }) => sum + width, 0);
  const tuckedWidth = isTucked ? after.width : after.width - partsWidth;
  const shown = Math.min(1, Math.max(0, (before.width - tuckedWidth) / partsWidth));
  animate(bar, [sizeOf(before), sizeOf(after)], TUCK);
  for (const [index, part] of parts.entries()) {
    const size = sizes[index];
    if (size == null || size.width === 0) continue;
    // Tucked parts are not displayed, but have to be until they are out of sight.
    const look = { display: "flex", flex: "none", ...sizeOf(size) };
    const frames = [
      { ...look, opacity: shown },
      { ...look, opacity: isTucked ? 0 : 1 },
    ];
    animate(part, frames, TUCK);
  }
}

/** From where it was to where it is now. */
export function move(host: HTMLElement, before: DOMRect, after: DOMRect): void {
  const [x, y] = [before.left - after.left, before.top - after.top];
  animate(host, [{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], MOVE);
}
