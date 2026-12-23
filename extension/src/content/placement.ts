import { CORNERS, type Corner } from "#/shared/storage.ts";

/** Smaller movements of the pointer are clicks. */
const DRAG_THRESHOLD_PX = 5;

const ARROWS: Record<string, (corner: Corner) => string> = {
  ArrowLeft: (corner) => corner.replace("right", "left"),
  ArrowRight: (corner) => corner.replace("left", "right"),
  ArrowUp: (corner) => corner.replace("bottom", "top"),
  ArrowDown: (corner) => corner.replace("top", "bottom"),
};

type Movable = {
  host: HTMLElement;
  bar: HTMLElement;
  /** Takes the arrow keys. */
  handle: HTMLElement;
  /** Puts the host into a corner, animating the way there. */
  onMove: (corner: Corner) => void;
};

/** Lets people drag the bar to another corner of the window, or send it there with the arrows. */
export function makeMovable({ host, bar, handle, onMove }: Movable): void {
  handle.addEventListener("keydown", (event) => {
    const next = ARROWS[event.key]?.(currentCorner(host));
    if (next == null) return;
    event.preventDefault();
    onMove(toCorner(next));
  });

  bar.addEventListener("pointerdown", (down) => {
    if (down.button !== 0) return;
    let isDragging = false;
    const over = new AbortController();
    const { signal } = over;

    const move = (event: PointerEvent) => {
      const [x, y] = [event.clientX - down.clientX, event.clientY - down.clientY];
      if (!isDragging && Math.hypot(x, y) < DRAG_THRESHOLD_PX) return;
      // Only now: a captured pointer would take the click away from the button under it.
      if (!isDragging) bar.setPointerCapture(event.pointerId);
      isDragging = true;
      bar.classList.add("dragging");
      host.style.transform = `translate(${x}px, ${y}px)`;
    };
    const end = () => {
      over.abort();
      if (!isDragging) return;
      bar.classList.remove("dragging");
      const { left, top, width, height } = bar.getBoundingClientRect();
      const vertical = top + height / 2 < window.innerHeight / 2 ? "top" : "bottom";
      const horizontal = left + width / 2 < window.innerWidth / 2 ? "left" : "right";
      onMove(`${vertical}-${horizontal}`);
    };
    window.addEventListener("pointermove", move, { signal });
    window.addEventListener("pointerup", end, { signal });
    window.addEventListener("pointercancel", end, { signal });
  });
}

const toCorner = (name: string) => CORNERS.find((corner) => corner === name) ?? "bottom-left";
const currentCorner = (host: HTMLElement) => toCorner(host.dataset["corner"] ?? "");
