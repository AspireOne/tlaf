/** The bar's movements. People who asked their system for less motion get none. */
const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)");
const EASING = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const RESIZE = { duration: 220, easing: EASING };

function animate(node: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
  return isReduced.matches ? null : node.animate(keyframes, options);
}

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

/** From the size it had to its present one, with the new content fading in. */
export function resize(bar: HTMLElement, content: HTMLElement, before: DOMRect): void {
  const size = ({ width, height }: DOMRect) => ({ width: `${width}px`, height: `${height}px` });
  animate(bar, [size(before), size(bar.getBoundingClientRect())], RESIZE);
  for (const part of content.children) animate(part, [{ opacity: 0 }, { opacity: 1 }], RESIZE);
}

/** From where it was to where it is now. */
export function move(host: HTMLElement, before: DOMRect, after: DOMRect): void {
  const [x, y] = [before.left - after.left, before.top - after.top];
  animate(host, [{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], RESIZE);
}
